import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { getCloudinary } from '../config/cloudinary.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { AppError } from '../middleware/error.middleware.js';
import { uploadAttachments, uploadNoteFile, deleteNoteFile, attachmentForClient } from '../services/note-attachment.service.js';

import { getNoteAccess, assertNoteUnlocked, requireOwner, requireEditor, noteStatusFlags } from '../services/note-access.service.js';
import { buildOwnedNotesWhere, notesOrderBy } from '../utils/note-query.js';
import { broadcastNoteUpdate, emitToNote } from '../realtime/socket.js';

const router = Router();
const noteId = z.coerce.number().int().min(1).max(2147483647);
const fields = {
  title: z.string().trim().min(1).max(255),
  content: z.string().min(1).refine(v => v.trim().length > 0)
    .refine(v => Buffer.byteLength(v, 'utf8') <= 65535, 'Content is too long.'),
  color: z.string().trim().min(1).max(32).nullable().optional(),
};
const createSchema = z.object(fields).strict();
const updateSchema = createSchema.partial().refine(
  value => Object.keys(value).length > 0, 'No changes supplied.'
);
const pinSchema = z.object({ is_pinned: z.boolean() }).strict();
const include = {
  note_labels: { include: { label: { select: { id: true, name: true } } } },
  _count: { select: { attachments: true, shares: true } },
};

// Khong bao gio tra password_hash cho frontend.
function serialize(note, detail = false, role = "owner") {
  const locked = note.password_hash !== null;
  return {
    id: note.id, user_id: note.user_id, title: note.title,
    content: locked && !detail ? null : note.content, color: note.color,
    pinned_at: note.pinned_at, created_at: note.created_at,
    updated_at: note.updated_at, ...noteStatusFlags(note),
    role, is_owner: role === "owner",
    labels: note.note_labels.map(item => item.label),
    attachments_count: note._count.attachments,
    ...(detail ? { attachments: (note.attachments ?? []).map(attachmentForClient) } : {}),
  };
}

function ok(res, data, status = 200) {
  return res.status(status).json({ success: true, data });
}
function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

// Khoa hang trong transaction de kiem tra quyen va trang thai khoa
// truoc khi sua/xoa, tranh thay doi dong thoi.
async function withUnlockedNote(req, action, timeout = 10000, editor = false) {
  const id = noteId.parse(req.params.id);
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw`SELECT id, password_hash FROM notes WHERE id = ${id} FOR UPDATE`;
    if (rows.length !== 1) throw new AppError('Note not found.', 404);
    const { role } = await getNoteAccess(req.auth.userId, id, tx);
    if (editor) requireEditor(role); else requireOwner(role);
    assertNoteUnlocked(req, rows[0]);
    return action(tx, id, role);
  }, { timeout });
}
const withOwnedUnlockedNote = withUnlockedNote;

// GET /api/notes: chi liet ke ghi chu cua tai khoan hien tai.
// Member A: search and label filters.
router.get('/', noStore, requireAuth, async (req, res) => {
  const notes = await prisma.note.findMany({
    where: buildOwnedNotesWhere(req.auth.userId, req.query),
    include,
    orderBy: notesOrderBy,
  });
  return ok(res, notes.map(note => serialize(note)));
});

// POST /api/notes: tao ghi chu; title va content la bat buoc.
router.post('/', noStore, requireAuth, async (req, res) => {
  const input = createSchema.parse(req.body);
  const userId = req.auth.userId;
  const prefs = input.color === undefined
    ? await prisma.userPreference.findUnique({ where: { user_id: userId },
        select: { default_note_color: true } }) : null;
  const note = await prisma.note.create({
    data: { ...input, color: input.color === undefined
      ? prefs?.default_note_color ?? null : input.color, user_id: userId },
    include: { ...include, attachments: true },
  });
  return ok(res, serialize(note, true), 201);
});

// GET /api/notes/:id: owner or authorized share recipient.
router.get('/:id', noStore, requireAuth, async (req, res) => {
  const id = noteId.parse(req.params.id);
  const result = await prisma.$transaction(async tx => {
    const { note: access, role } = await getNoteAccess(req.auth.userId, id, tx);
    assertNoteUnlocked(req, access);
    const note = await tx.note.findUnique({ where: { id }, include: { ...include, attachments: true } });
    if (!note) throw new AppError('Note not found.', 404);
    assertNoteUnlocked(req, note);
    return serialize(note, true, role);
  });
  return ok(res, result);
});

router.put('/:id', noStore, requireAuth, async (req, res) => {
  const data = updateSchema.parse(req.body);
  const { note, role } = await withUnlockedNote(req, async (tx, id, role) => {
    const note = await tx.note.update({ where: { id }, data, include: { ...include, attachments: true } });
    return { note, role };
  }, 10000, true);
  broadcastNoteUpdate(note.id, note, req.user);
  return ok(res, serialize(note, true, role));
});

// Atomic optimistic check for offline mutations; ordinary online routes remain unchanged.
const syncSchema = z.object({
  expected: z.object({updated_at: z.string().refine(v => Number.isFinite(Date.parse(v))), title: z.string(), content: z.string(), is_pinned: z.boolean()}).strict(),
  desired: z.object({title:fields.title, content:fields.content, is_pinned:z.boolean()}).strict().nullable(),
}).strict();
router.put('/:id/offline-sync', noStore, requireAuth, async (req,res) => {
  const {expected,desired} = syncSchema.parse(req.body);
  const note = await withOwnedUnlockedNote(req, async (tx,id) => {
    const current = await tx.note.findUnique({where:{id},include});
    if (current.password_hash !== null || current._count.shares > 0) throw new AppError('Locked or shared notes cannot be edited offline.',409);
    if (current.updated_at.getTime() !== Date.parse(expected.updated_at) || current.title !== expected.title || current.content !== expected.content || (current.pinned_at !== null) !== expected.is_pinned) {
      throw new AppError('Sync conflict detected.',409);
    }
    if (!desired) {
      const rows = await tx.attachment.findMany({where:{note_id:id}});
      for (const row of rows) await deleteNoteFile(row);
      await tx.note.delete({where:{id}});
      return null;
    }
    return tx.note.update({where:{id},data:{title:desired.title,content:desired.content,pinned_at:desired.is_pinned ? (current.pinned_at ?? new Date()) : null},include});
  },330000);
  if (note) broadcastNoteUpdate(note.id, note, req.user);
  return ok(res,note ? serialize(note) : null);
});

// Verify ownership before accepting multipart uploads, then re-check in transaction.
async function checkAttachmentAccess(req, res, next) {
  await withOwnedUnlockedNote(req, () => null);
  getCloudinary(); // Fail before allocating multipart buffers if storage is not configured.
  next();
}
router.post('/:id/attachments', noStore, requireAuth, checkAttachmentAccess, (req, res, next) => {
  uploadAttachments(req, res, error => {
    if (error?.code === 'LIMIT_FILE_SIZE') return next(new AppError('Each attachment must not exceed 10 MB.', 413));
    if (error) return next(new AppError(error.message || 'Invalid upload.', 400));
    next();
  });
}, async (req, res) => {
  if (!req.files?.length) throw new AppError('Select at least one file.', 400);
  const uploaded = [];
  let note;
  try {
    note = await withOwnedUnlockedNote(req, async (tx, id) => {
      for (const file of req.files) {
        const data = await uploadNoteFile(file);
        uploaded.push(data);
        await tx.attachment.create({ data: { ...data, note_id: id } });
      }
      return tx.note.update({ where: { id }, data: { updated_at: new Date() }, include: { ...include, attachments: true } });
    }, 330000);
  } catch (error) {
    // Compensate for uploads when the DB transaction fails.
    for (const row of uploaded) {
      try { await deleteNoteFile(row); } catch { console.error('Note attachment rollback cleanup failed.'); }
    }
    throw error;
  }
  return ok(res, serialize(note, true), 201);
});

router.delete('/:id/attachments/:aid', noStore, requireAuth, async (req, res) => {
  const aid = noteId.parse(req.params.aid);
  const note = await withOwnedUnlockedNote(req, async (tx, id) => {
    const row = await tx.attachment.findFirst({ where: { id: aid, note_id: id } });
    if (!row) throw new AppError('Attachment not found.', 404);
    await deleteNoteFile(row);
    await tx.attachment.delete({ where: { id: aid } });
    return tx.note.update({ where: { id }, data: { updated_at: new Date() }, include: { ...include, attachments: true } });
  }, 75000);
  return ok(res, serialize(note, true));
});

// DELETE /api/notes/:id: remove cloud files before DB cascade.
router.delete('/:id', noStore, requireAuth, async (req, res) => {
  const id = await withOwnedUnlockedNote(req, async (tx, id) => {
    const rows = await tx.attachment.findMany({ where: { note_id: id } });
    for (const row of rows) await deleteNoteFile(row);
    await tx.note.delete({ where: { id } });
    return id;
  }, 330000);
  emitToNote(id, "note:access-changed", { note_id: id });
  return ok(res, { id });
});

// PUT /api/notes/:id/pin: idempotent, giu thoi diem ghim neu da ghim.
router.put('/:id/pin', noStore, requireAuth, async (req, res) => {
  const { is_pinned } = pinSchema.parse(req.body);
  const note = await withOwnedUnlockedNote(req, async (tx, id) => {
    const current = await tx.note.findUnique({ where: { id }, include });
    if ((current.pinned_at !== null) === is_pinned) return current;
    return tx.note.update({ where: { id },
      data: { pinned_at: is_pinned ? new Date() : null }, include });
  });
  return ok(res, serialize(note));
});

export default router;
