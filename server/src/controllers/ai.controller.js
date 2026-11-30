// ==========================================
// MEMBER C - AI SUMMARY AND AI QUESTION & ANSWER
// ==========================================

import { z } from "zod";

import { prisma } from "../config/prisma.js";
import { AppError } from "../middleware/error.middleware.js";

import {
    getNoteAccess,
    assertNoteUnlocked
} from "../services/note-access.service.js";

import {
    generateText,
    embedTexts,
    cosineSimilarity
} from "../services/gemini.service.js";

import { noteIdSchema } from "../validators/note-lock.validator.js";

const MAX_NOTE_CHARS = 8000;
const MAX_NOTES_SEARCHED = 300;
const TOP_K = 5;
const MIN_SCORE = 0.35;

const askSchema = z.object({
    question: z.string({ message: "Enter a question." })
        .trim()
        .min(3, "Your question is too short.")
        .max(500, "Your question must not exceed 500 characters.")
});

function noteText(note) {
    return `${note.title}\n\n${note.content}`.slice(0, MAX_NOTE_CHARS);
}

// ==========================================
// POST /api/ai/summary/:noteId
// ==========================================

export async function summarizeNote(req, res) {
    const noteId = noteIdSchema.parse(req.params.noteId);

    // Owner or anyone the note is shared with.
    const { note } = await getNoteAccess(req.auth.userId, noteId);

    // Locked notes must be unlocked first.
    assertNoteUnlocked(req, note);

    if (note.content.trim().length < 20) {
        throw new AppError("The note is too short to summarize.", 422);
    }

    const summary = await generateText({
        system: [
            "You summarize personal notes.",
            "Write a concise summary (3-6 bullet points or a short paragraph)",
            "that keeps the main ideas, key facts, names, numbers and dates.",
            "Do not add information that is not in the note.",
            "Answer in the same language as the note."
        ].join(" "),

        prompt: `Note title: ${note.title}\n\nNote content:\n${note.content.slice(0, MAX_NOTE_CHARS)}`,

        // Slight variation so "Regenerate" gives a fresh version.
        temperature: 0.6
    });

    return res.status(200).json({
        success: true,

        data: {
            note_id: noteId,
            summary,
            generated_at: new Date().toISOString()
        }
    });
}

// ==========================================
// EMBEDDINGS (computed lazily, only when stale)
// ==========================================

async function loadSearchableNotes(userId) {
    // Own notes + notes shared with me. Locked notes are excluded.
    return prisma.note.findMany({
        where: {
            password_hash: null,

            OR: [
                { user_id: userId },
                { shares: { some: { recipient_id: userId } } }
            ]
        },

        select: {
            id: true,
            user_id: true,
            title: true,
            content: true,
            updated_at: true,

            embedding: {
                select: {
                    vector: true,
                    updated_at: true
                }
            }
        },

        orderBy: {
            updated_at: "desc"
        },

        take: MAX_NOTES_SEARCHED
    });
}

async function refreshStaleEmbeddings(notes) {
    const stale = notes.filter(note =>
        !note.embedding ||
        !Array.isArray(note.embedding.vector) ||
        note.embedding.vector.length !== 768 ||
        !note.embedding.vector.every(Number.isFinite) ||
        note.embedding.updated_at < note.updated_at
    );

    if (stale.length === 0) return;

    const vectors = await embedTexts(
        stale.map(noteText),
        "RETRIEVAL_DOCUMENT"
    );

    await prisma.$transaction(stale.map((note, index) =>
        prisma.noteEmbedding.upsert({
            where: { note_id: note.id },
            create: { note_id: note.id, vector: vectors[index] },
            update: { vector: vectors[index] }
        })
    ));

    stale.forEach((note, index) => {
        note.embedding = { vector: vectors[index] };
    });
}

// ==========================================
// POST /api/ai/ask
// ==========================================

export async function askNotes(req, res) {
    const userId = req.auth.userId;
    const { question } = askSchema.parse(req.body);

    const notes = await loadSearchableNotes(userId);

    if (notes.length === 0) {
        return res.status(200).json({
            success: true,

            data: {
                answer: "You do not have any notes that can be searched yet. Locked notes are not used by AI.",
                references: []
            }
        });
    }

    await refreshStaleEmbeddings(notes);

    const [questionVector] = await embedTexts([question], "RETRIEVAL_QUERY");

    // Semantic search: cosine similarity, not keyword matching.
    const ranked = notes
        .map(note => ({
            note,
            score: cosineSimilarity(questionVector, note.embedding.vector)
        }))
        .filter(item => item.score >= MIN_SCORE)
        .sort((a, b) => b.score - a.score)
        .slice(0, TOP_K);

    if (ranked.length === 0) {
        return res.status(200).json({
            success: true,

            data: {
                answer: "I could not find any note related to your question.",
                references: []
            }
        });
    }

    const context = ranked
        .map((item, index) =>
            `[${index + 1}] Title: ${item.note.title}\n${item.note.content.slice(0, 3000)}`
        )
        .join("\n\n---\n\n");

    const answer = await generateText({
        system: [
            "You answer questions using ONLY the user's notes provided below.",
            "Combine information from several notes when useful.",
            "Cite the notes you used with their numbers, e.g. [1] or [2][3].",
            "If the notes do not contain the answer, say so clearly instead of guessing.",
            "Answer in the same language as the question. Be concise."
        ].join(" "),

        prompt: `Notes:\n\n${context}\n\nQuestion: ${question}`,
        temperature: 0.2
    });

    // Only list notes the answer actually cited (fallback: all retrieved).
    const cited = new Set(
        [...answer.matchAll(/\[(\d+)\]/g)].map(match => Number(match[1]))
    );

    const references = ranked
        .map((item, index) => ({
            index: index + 1,
            note_id: item.note.id,
            title: item.note.title,
            snippet: item.note.content.slice(0, 160),
            score: Number(item.score.toFixed(3)),
            is_owner: item.note.user_id === userId
        }))
        .filter(ref => cited.size === 0 || cited.has(ref.index));

    return res.status(200).json({
        success: true,
        data: { answer, references }
    });
}
