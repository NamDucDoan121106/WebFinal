// ==========================================
// MEMBER C - NOTE ACCESS AND UNLOCK SESSIONS
// ==========================================
//
// Shared helper used by every note feature:
//   - who can open a note (owner / shared edit / shared read)
//   - whether a password-protected note was unlocked
//
// Member B: call getNoteAccess() + assertNoteUnlocked()
// in GET/PUT/DELETE /api/notes/:id before touching a note.

import crypto from "node:crypto";
import jwt from "jsonwebtoken";

import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/error.middleware.js";

export const UNLOCK_HEADER = "x-note-unlock";

const UNLOCK_AUDIENCE = "note-unlock";
const UNLOCK_TTL = "30m";

// Short fingerprint of the current note password hash.
// Changing or disabling the password changes it,
// so every older unlock token stops working.
function passwordFingerprint(passwordHash) {
    return crypto
        .createHash("sha256")
        .update(passwordHash)
        .digest("base64url")
        .slice(0, 16);
}

// ==========================================
// ACCESS ROLE
// ==========================================

// Returns { note, role } where role is
// "owner" | "edit" | "read". Throws 404 when the
// user has no access (do not reveal that it exists).
export async function getNoteAccess(userId, noteId, db = prisma) {
    const note = await db.note.findUnique({
        where: {
            id: noteId
        },

        select: {
            id: true,
            user_id: true,
            title: true,
            content: true,
            password_hash: true,
            updated_at: true,

            shares: {
                where: {
                    recipient_id: userId
                },

                select: {
                    permission: true
                }
            }
        }
    });

    if (!note) {
        throw new AppError("Note not found.", 404);
    }

    if (note.user_id === userId) {
        return { note, role: "owner" };
    }

    const share = note.shares[0];

    if (!share) {
        throw new AppError("Note not found.", 404);
    }

    return {
        note,
        role: share.permission === "edit" ? "edit" : "read"
    };
}

export function canEdit(role) {
    return role === "owner" || role === "edit";
}

export function requireOwner(role) {
    if (role !== "owner") {
        throw new AppError(
            "Only the note owner can do this.",
            403
        );
    }
}

export function requireEditor(role) {
    if (!canEdit(role)) {
        throw new AppError(
            "You only have read-only access to this note.",
            403
        );
    }
}

// ==========================================
// UNLOCK TOKENS
// ==========================================

export function createUnlockToken(userId, note) {
    return jwt.sign(
        {
            nid: note.id,
            fp: passwordFingerprint(note.password_hash)
        },

        env.JWT_SECRET,

        {
            subject: String(userId),
            audience: UNLOCK_AUDIENCE,
            issuer: "note-app",
            algorithm: "HS256",
            expiresIn: UNLOCK_TTL
        }
    );
}

export function isUnlockTokenValid(token, userId, note) {
    if (!note.password_hash) return true;

    if (typeof token !== "string" || !token) return false;

    try {
        const payload = jwt.verify(token, env.JWT_SECRET, {
            algorithms: ["HS256"],
            audience: UNLOCK_AUDIENCE,
            issuer: "note-app"
        });

        return (
            payload.sub === String(userId) &&
            payload.nid === note.id &&
            payload.fp === passwordFingerprint(note.password_hash)
        );
    } catch {
        return false;
    }
}

// Throws 423 (Locked) when the note is protected
// and the request does not carry a valid unlock token.
export function assertNoteUnlocked(req, note) {
    const token = req.get(UNLOCK_HEADER);

    if (!isUnlockTokenValid(token, req.auth.userId, note)) {
        throw new AppError(
            "This note is password-protected. Enter the password first.",
            423
        );
    }
}

// Status flags for list/grid icons (Member B).
export function noteStatusFlags(note) {
    return {
        is_pinned: note.pinned_at !== null && note.pinned_at !== undefined,
        is_locked: Boolean(note.password_hash),
        is_shared: Array.isArray(note.shares)
            ? note.shares.length > 0
            : Boolean(note._count?.shares)
    };
}
