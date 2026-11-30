// ==========================================
// MEMBER C - REAL-TIME COLLABORATION (Socket.IO)
// ==========================================
//
// Rooms:
//   user:{id}  - personal notifications (shares)
//   note:{id}  - everyone currently editing a note
//
// Client -> server events:
//   note:join   { noteId, unlockToken? }        (ack)
//   note:leave  { noteId }
//   note:edit   { noteId, title, content, unlockToken? }  (ack)
//
// Server -> client events:
//   note:updated        { noteId, title, content, updated_at, by }
//   note:presence       { noteId, users: [{ id, display_name, avatar_url, role }] }
//   note:access-changed { note_id }
//   share:received / share:updated / share:revoked

import { Server } from "socket.io";
import { z } from "zod";

import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { COOKIE_NAME, verifyToken } from "../utils/jwt.js";

import {
    getNoteAccess,
    canEdit,
    isUnlockTokenValid
} from "../services/note-access.service.js";

let io = null;

// noteId -> Map(socketId -> user info)
const presence = new Map();

const joinSchema = z.object({
    noteId: z.coerce.number().int().positive(),
    unlockToken: z.string().max(2000).optional()
});

const editSchema = z.object({
    noteId: z.coerce.number().int().positive(),
    title: z.string().trim().min(1, "Title is required.").max(255),
    content: z.string().min(1, "Content is required.").max(65535),
    unlockToken: z.string().max(2000).optional()
});

function readCookie(header, name) {
    if (!header) return null;

    for (const part of header.split(";")) {
        const [key, ...rest] = part.trim().split("=");

        if (key === name) {
            return decodeURIComponent(rest.join("="));
        }
    }

    return null;
}

// Same rules as requireAuth: valid JWT + current token_version.
async function authenticateSocket(socket, next) {
    try {
        const token = readCookie(socket.handshake.headers.cookie, COOKIE_NAME);

        if (!token) throw new Error("Authentication required.");

        const payload = verifyToken(token);

        const user = await prisma.user.findUnique({
            where: {
                id: Number(payload.sub)
            },

            select: {
                id: true,
                display_name: true,
                avatar_url: true,
                token_version: true
            }
        });

        if (!user || user.token_version !== payload.token_version) {
            throw new Error("Session is no longer valid.");
        }

        socket.data.user = {
            id: user.id,
            display_name: user.display_name,
            avatar_url: user.avatar_url
        };

        next();
    } catch {
        next(new Error("Unauthorized"));
    }
}

function noteRoom(noteId) {
    return `note:${noteId}`;
}

function broadcastPresence(noteId) {
    const members = presence.get(noteId);

    // One entry per user even with several tabs open.
    const users = members
        ? [...new Map([...members.values()].map(user => [user.id, user])).values()]
        : [];

    io.to(noteRoom(noteId)).emit("note:presence", { noteId, users });
}

function leaveNote(socket, noteId) {
    socket.leave(noteRoom(noteId));

    const members = presence.get(noteId);

    if (members) {
        members.delete(socket.id);

        if (members.size === 0) presence.delete(noteId);
    }

    socket.data.notes?.delete(noteId);

    broadcastPresence(noteId);
}

function errorMessage(error) {
    if (error instanceof z.ZodError) {
        return error.issues[0]?.message || "Invalid data.";
    }

    return error?.statusCode ? error.message : "Something went wrong.";
}

function registerHandlers(socket) {
    const user = socket.data.user;

    socket.data.notes = new Map();
    socket.join(`user:${user.id}`);

    socket.on("note:join", async (input, ack = () => {}) => {
        try {
            const { noteId, unlockToken } = joinSchema.parse(input);
            const { note, role } = await getNoteAccess(user.id, noteId);

            if (!isUnlockTokenValid(unlockToken, user.id, note)) {
                return ack({ ok: false, locked: true, message: "Note is locked." });
            }

            socket.join(noteRoom(noteId));
            socket.data.notes.set(noteId, unlockToken);

            if (!presence.has(noteId)) presence.set(noteId, new Map());

            presence.get(noteId).set(socket.id, { ...user, role });

            broadcastPresence(noteId);

            return ack({ ok: true, role });
        } catch (error) {
            return ack({ ok: false, message: errorMessage(error) });
        }
    });

    socket.on("note:leave", input => {
        const noteId = Number(input?.noteId);

        if (socket.data.notes.has(noteId)) leaveNote(socket, noteId);
    });

    socket.on("note:edit", async (input, ack = () => {}) => {
        try {
            const { noteId, title, content, unlockToken } = editSchema.parse(input);

            if (!socket.data.notes.has(noteId)) {
                return ack({ ok: false, message: "Join the note first." });
            }

            // Re-check every time: permission may have been
            // changed or revoked while the editor is open.
            const { note, role } = await getNoteAccess(user.id, noteId);

            if (!canEdit(role)) {
                return ack({ ok: false, message: "You only have read-only access." });
            }

            const token = unlockToken || socket.data.notes.get(noteId);

            if (!isUnlockTokenValid(token, user.id, note)) {
                return ack({ ok: false, locked: true, message: "Note is locked." });
            }

            const updated = await prisma.note.update({
                where: {
                    id: noteId
                },

                data: {
                    title,
                    content
                },

                select: {
                    id: true,
                    title: true,
                    content: true,
                    updated_at: true
                }
            });

            // Everyone else in the room sees the change instantly.
            socket.to(noteRoom(noteId)).emit("note:updated", {
                noteId,
                title: updated.title,
                content: updated.content,
                updated_at: updated.updated_at,
                by: { id: user.id, display_name: user.display_name }
            });

            return ack({ ok: true, updated_at: updated.updated_at });
        } catch (error) {
            return ack({ ok: false, message: errorMessage(error) });
        }
    });

    socket.on("disconnect", () => {
        for (const noteId of [...socket.data.notes.keys()]) {
            leaveNote(socket, noteId);
        }
    });
}

export function initSocket(httpServer) {
    io = new Server(httpServer, {
        path: "/socket.io",

        cors: {
            origin: new URL(env.APP_URL).origin,
            credentials: true
        }
    });

    io.use(authenticateSocket);
    io.on("connection", registerHandlers);

    return io;
}

// Helpers for HTTP controllers (safe before init).
export function emitToUser(userId, event, payload) {
    io?.to(`user:${userId}`).emit(event, payload);
}

export function emitToNote(noteId, event, payload) {
    io?.to(noteRoom(noteId)).emit(event, payload);
}

// Member B: call after PUT /api/notes/:id so open
// collaborators also see edits made through the REST API.
export function broadcastNoteUpdate(noteId, note, byUser) {
    io?.to(noteRoom(noteId)).emit("note:updated", {
        noteId,
        title: note.title,
        content: note.content,
        updated_at: note.updated_at,
        by: byUser ? { id: byUser.id, display_name: byUser.display_name } : null
    });
}
