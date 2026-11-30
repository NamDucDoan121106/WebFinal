// ==========================================
// MEMBER C - GOOGLE GEMINI CLIENT (REST, no SDK)
// ==========================================

import { env } from "../config/env.js";
import { AppError } from "../middleware/error.middleware.js";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const REQUEST_TIMEOUT = 30000;

function requireKey() {
    if (!env.GEMINI_API_KEY) {
        throw new AppError("AI features are not configured on the server.", 503);
    }
}

async function callGemini(path, body) {
    requireKey();

    let response;

    try {
        response = await fetch(`${API_BASE}/${path}`, {
            method: "POST",

            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": env.GEMINI_API_KEY
            },

            body: JSON.stringify(body),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT)
        });
    } catch {
        throw new AppError("The AI service is not reachable. Please try again.", 503);
    }

    if (response.status === 429) {
        throw new AppError("AI quota reached. Please wait a moment and try again.", 429);
    }

    if (!response.ok) {
        console.error("Gemini request failed; HTTP status:", response.status);

        throw new AppError("The AI service could not process this request.", 502);
    }

    return response.json();
}

// Plain text generation.
export async function generateText({ system, prompt, temperature = 0.3 }) {
    const data = await callGemini(
        `models/${env.GEMINI_MODEL}:generateContent`,
        {
            systemInstruction: {
                parts: [{ text: system }]
            },

            contents: [
                {
                    role: "user",
                    parts: [{ text: prompt }]
                }
            ],

            generationConfig: {
                temperature,
                maxOutputTokens: 1024
            }
        }
    );

    const text = data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("")
        .trim();

    if (!text) {
        throw new AppError("The AI returned an empty answer. Please try again.", 502);
    }

    return text;
}

// Embeddings for several texts at once (max 100 per call).
export async function embedTexts(texts, taskType) {
    const model = `models/${env.GEMINI_EMBEDDING_MODEL}`;
    const vectors = [];

    for (let start = 0; start < texts.length; start += 100) {
        const batch = texts.slice(start, start + 100);

        const data = await callGemini(`${model}:batchEmbedContents`, {
            requests: batch.map(text => ({
                model,
                taskType,
                outputDimensionality: 768,
                content: {
                    parts: [{ text }]
                }
            }))
        });

        for (const item of data.embeddings || []) {
            vectors.push(item.values);
        }
    }

    if (vectors.length !== texts.length || vectors.some(vector => !Array.isArray(vector) || vector.length !== 768 || !vector.every(Number.isFinite))) {
        throw new AppError("The AI service returned incomplete embeddings.", 502);
    }

    return vectors;
}

export function cosineSimilarity(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length || !a.every(Number.isFinite) || !b.every(Number.isFinite)) return 0;
    let dot = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }

    if (normA === 0 || normB === 0) return 0;

    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
