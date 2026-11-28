// ==========================================
// MEMBER C - NOTE SHARING
// ==========================================

import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/error.middleware.js";
import { sendEmail } from "../services/mail.service.js";
import { emitToUser, emitToNote } from "../realtime/socket.js";

import {
    getNoteAccess,
    requireOwner
} from "../services/note-access.service.js";

import {
    noteIdSchema,
    shareIdSchema,
    createSharesSchema,
    updateShareSchema
} from "../validators/share.validator.js";

const recipientSelect = {
    id: true,
    email: true,
    display_name: true,
    avatar_url: true
};

function formatShare(share) {
    return {
        id: share.id,
        note_id: share.note_id,
        permission: share.permission,
        shared_at: share.shared_at,
        recipient: share.recipient
    };
}

async function listShares(noteId) {
    const shares = await prisma.noteShare.findMany({
        where: {
            note_id: noteId
        },

        select: {
            id: true,
            note_id: true,
            permission: true,
            shared_at: true,
            recipient: {
                select: recipientSelect
            }
        },

        orderBy: {
            shared_at: "asc"
        }
    });

    return shares.map(formatShare);
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

async function notifyRecipient({ owner, recipient, note, permission }) {
    const link = new URL("/shared", env.APP_URL).toString();
    const access = permission === "edit" ? "can edit" : "read-only";

    // Title only: content of a locked note must never leave the app.
    const title = note.title || "Untitled note";

    await sendEmail({
        to: recipient.email,
        subject: `${owner.display_name} shared a note with you`,

        text: [
            `Hi ${recipient.display_name},`,
            "",
            `${owner.display_name} (${owner.email}) shared the note "${title}" with you (${access}).`,
            "",
            `Open your shared notes: ${link}`
        ].join("\n"),

        html: `
            <p>Hi ${escapeHtml(recipient.display_name)},</p>
            <p><strong>${escapeHtml(owner.display_name)}</strong>
               (${escapeHtml(owner.email)}) shared the note
               <strong>"${escapeHtml(title)}"</strong> with you
               (${access}).</p>
            <p><a href="${escapeHtml(link)}">Open your shared notes</a></p>
        `
    });
}

// GET /api/notes/:id/shares
export async function getShares(req, res) {
    const noteId = noteIdSchema.parse(req.params.id);
    const { role } = await getNoteAccess(req.auth.userId, noteId);

    requireOwner(role);

    return res.status(200).json({
        success: true,
        data: await listShares(noteId)
    });
}

// POST /api/notes/:id/shares
export async function createShares(req, res) {
    const userId = req.auth.userId;
    const noteId = noteIdSchema.parse(req.params.id);
    const { emails, permission } = createSharesSchema.parse(req.body);

    const { note, role } = await getNoteAccess(userId, noteId);

    requireOwner(role);

    const uniqueEmails = [...new Set(emails)];

    if (uniqueEmails.includes(req.user.email.toLowerCase())) {
        throw new AppError("You cannot share a note with yourself.", 400);
    }

    // Every recipient must be a registered user.
    const recipients = await prisma.user.findMany({
        where: {
            email: {
                in: uniqueEmails
            }
        },

        select: recipientSelect
    });

    const found = new Set(recipients.map(user => user.email.toLowerCase()));
    const missing = uniqueEmails.filter(email => !found.has(email));

    if (missing.length > 0) {
        throw new AppError(
            `No registered account for: ${missing.join(", ")}`,
            404
        );
    }

    const existing = await prisma.noteShare.findMany({
        where: {
            note_id: noteId,
            recipient_id: {
                in: recipients.map(user => user.id)
            }
        },

        select: {
            recipient_id: true
        }
    });

    const alreadyShared = new Set(existing.map(share => share.recipient_id));
    const newRecipients = recipients.filter(user => !alreadyShared.has(user.id));

    // Existing recipients get the new permission;
    // new recipients get a fresh share record.
    await prisma.$transaction([
        prisma.noteShare.updateMany({
            where: {
                note_id: noteId,
                recipient_id: {
                    in: [...alreadyShared]
                }
            },

            data: {
                permission
            }
        }),

        prisma.noteShare.createMany({
            data: newRecipients.map(user => ({
                note_id: noteId,
                owner_id: userId,
                recipient_id: user.id,
                permission
            })),

            skipDuplicates: true
        })
    ]);

    // Notifications must not block or fail the share.
    let emailFailures = 0;

    await Promise.all(newRecipients.map(async recipient => {
        emitToUser(recipient.id, "share:received", {
            note_id: noteId,
            from: req.user.display_name
        });

        try {
            await notifyRecipient({
                owner: req.user,
                recipient,
                note,
                permission
            });
        } catch (error) {
            emailFailures++;
            console.error("Share email failed:", error.message);
        }
    }));

    for (const userIdWithNewPermission of alreadyShared) {
        emitToUser(userIdWithNewPermission, "share:updated", {
            note_id: noteId,
            permission
        });
    }

    emitToNote(noteId, "note:access-changed", { note_id: noteId });

    return res.status(201).json({
        success: true,
        data: await listShares(noteId),

        message: emailFailures > 0
            ? "Note shared, but some notification emails could not be sent."
            : "Note shared successfully."
    });
}

// PUT /api/notes/:id/shares/:shareId
export async function updateShare(req, res) {
    const noteId = noteIdSchema.parse(req.params.id);
    const shareId = shareIdSchema.parse(req.params.shareId);
    const { permission } = updateShareSchema.parse(req.body);

    const { role } = await getNoteAccess(req.auth.userId, noteId);

    requireOwner(role);

    const share = await prisma.noteShare.findFirst({
        where: {
            id: shareId,
            note_id: noteId
        }
    });

    if (!share) {
        throw new AppError("Share not found.", 404);
    }

    await prisma.noteShare.update({
        where: {
            id: shareId
        },

        data: {
            permission
        }
    });

    emitToUser(share.recipient_id, "share:updated", {
        note_id: noteId,
        permission
    });

    emitToNote(noteId, "note:access-changed", { note_id: noteId });

    return res.status(200).json({
        success: true,
        data: await listShares(noteId),
        message: "Permission updated."
    });
}

// DELETE /api/notes/:id/shares/:shareId
export async function revokeShare(req, res) {
    const noteId = noteIdSchema.parse(req.params.id);
    const shareId = shareIdSchema.parse(req.params.shareId);

    const { role } = await getNoteAccess(req.auth.userId, noteId);

    requireOwner(role);

    const share = await prisma.noteShare.findFirst({
        where: {
            id: shareId,
            note_id: noteId
        }
    });

    if (!share) {
        throw new AppError("Share not found.", 404);
    }

    await prisma.noteShare.delete({
        where: {
            id: shareId
        }
    });

    emitToUser(share.recipient_id, "share:revoked", {
        note_id: noteId
    });

    emitToNote(noteId, "note:access-changed", { note_id: noteId });

    return res.status(200).json({
        success: true,
        data: await listShares(noteId),
        message: "Access revoked."
    });
}

// GET /api/shared-with-me
export async function getSharedWithMe(req, res) {
    const shares = await prisma.noteShare.findMany({
        where: {
            recipient_id: req.auth.userId
        },

        select: {
            id: true,
            permission: true,
            shared_at: true,
            seen: true,

            owner: {
                select: recipientSelect
            },

            note: {
                select: {
                    id: true,
                    title: true,
                    content: true,
                    color: true,
                    pinned_at: true,
                    password_hash: true,
                    updated_at: true
                }
            }
        },

        orderBy: {
            shared_at: "desc"
        }
    });

    const data = shares.map(share => {
        const locked = Boolean(share.note.password_hash);

        return {
            share_id: share.id,
            permission: share.permission,
            shared_at: share.shared_at,
            seen: share.seen,
            owner: share.owner,

            note: {
                id: share.note.id,
                title: share.note.title,
                // Never send the content of a locked note in a list.
                content: locked ? null : share.note.content,
                color: share.note.color,
                updated_at: share.note.updated_at,
                is_locked: locked,
                is_shared: true
            }
        };
    });

    return res.status(200).json({
        success: true,

        data,

        meta: {
            unseen: data.filter(item => !item.seen).length
        }
    });
}

// GET /api/shared-with-me/unseen-count
export async function getUnseenCount(req, res) {
    const unseen = await prisma.noteShare.count({
        where: {
            recipient_id: req.auth.userId,
            seen: false
        }
    });

    return res.status(200).json({
        success: true,
        data: { unseen }
    });
}

// POST /api/shared-with-me/seen
export async function markSharesSeen(req, res) {
    await prisma.noteShare.updateMany({
        where: {
            recipient_id: req.auth.userId,
            seen: false
        },

        data: {
            seen: true
        }
    });

    return res.status(200).json({
        success: true,
        message: "Notifications cleared."
    });
}
