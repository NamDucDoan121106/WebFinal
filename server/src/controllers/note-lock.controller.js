// ==========================================
// MEMBER C - PASSWORD-PROTECTED NOTES
// ==========================================

import bcrypt from "bcrypt";

import { prisma } from "../config/prisma.js";
import { AppError } from "../middleware/error.middleware.js";

import {
    getNoteAccess,
    requireOwner,
    createUnlockToken
} from "../services/note-access.service.js";

import {
    noteIdSchema,
    enableLockSchema,
    currentPasswordSchema,
    changeLockSchema
} from "../validators/note-lock.validator.js";

const BCRYPT_ROUNDS = 12;

async function verifyNotePassword(note, password) {
    if (!note.password_hash) {
        throw new AppError(
            "This note is not password-protected.",
            400
        );
    }

    const valid = await bcrypt.compare(password, note.password_hash);

    if (!valid) {
        throw new AppError("Incorrect note password.", 403);
    }
}

async function saveNotePassword(noteId, passwordHash) {
    // Raw update keeps updated_at unchanged:
    // locking is not an edit of the note content.
    await prisma.$executeRaw`
        UPDATE notes
        SET password_hash = ${passwordHash}
        WHERE id = ${noteId}
    `;
}

// POST /api/notes/:id/lock
export async function enableLock(req, res) {
    const noteId = noteIdSchema.parse(req.params.id);
    const { password } = enableLockSchema.parse(req.body);

    const { note, role } = await getNoteAccess(req.auth.userId, noteId);

    requireOwner(role);

    if (note.password_hash) {
        throw new AppError(
            "This note is already password-protected.",
            409
        );
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    await saveNotePassword(noteId, passwordHash);

    return res.status(200).json({
        success: true,

        data: {
            note_id: noteId,
            is_locked: true,
            // The owner just proved the password,
            // so keep the note open in this session.
            unlock_token: createUnlockToken(req.auth.userId, {
                id: noteId,
                password_hash: passwordHash
            })
        },

        message: "Password protection enabled."
    });
}

// POST /api/notes/:id/unlock
export async function unlockNote(req, res) {
    const noteId = noteIdSchema.parse(req.params.id);
    const { current_password } = currentPasswordSchema.parse(req.body);

    // Owner and every share recipient must enter the password.
    const { note } = await getNoteAccess(req.auth.userId, noteId);

    await verifyNotePassword(note, current_password);

    return res.status(200).json({
        success: true,

        data: {
            note_id: noteId,
            unlock_token: createUnlockToken(req.auth.userId, note),
            expires_in: 30 * 60
        },

        message: "Note unlocked."
    });
}

// POST /api/notes/:id/change-lock
export async function changeLock(req, res) {
    const noteId = noteIdSchema.parse(req.params.id);
    const { current_password, password } =
        changeLockSchema.parse(req.body);

    const { note, role } = await getNoteAccess(req.auth.userId, noteId);

    requireOwner(role);

    await verifyNotePassword(note, current_password);

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    await saveNotePassword(noteId, passwordHash);

    return res.status(200).json({
        success: true,

        data: {
            note_id: noteId,
            unlock_token: createUnlockToken(req.auth.userId, {
                id: noteId,
                password_hash: passwordHash
            })
        },

        message: "Note password changed."
    });
}

// POST /api/notes/:id/disable-lock
export async function disableLock(req, res) {
    const noteId = noteIdSchema.parse(req.params.id);
    const { current_password } = currentPasswordSchema.parse(req.body);

    const { note, role } = await getNoteAccess(req.auth.userId, noteId);

    requireOwner(role);

    // Final confirmation: re-enter the current password.
    await verifyNotePassword(note, current_password);

    await saveNotePassword(noteId, null);

    return res.status(200).json({
        success: true,

        data: {
            note_id: noteId,
            is_locked: false
        },

        message: "Password protection disabled."
    });
}
