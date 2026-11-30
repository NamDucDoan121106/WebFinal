import Dexie from 'dexie';

// Only a per-account snapshot of owned, unlocked, unshared notes.
// Never save cookies, access tokens or signed attachment URLs here.
const db = new Dexie('WebFinalMemberBOffline');
db.version(1).stores({ snapshots: 'userId' });

function cacheable(note, userId) {
  return String(note.user_id) === userId && note.is_locked === false && note.is_shared === false;
}
function safeNote(note) {
  return {
    id: note.id, user_id: note.user_id, title: note.title, content: note.content,
    color: note.color, pinned_at: note.pinned_at, created_at: note.created_at,
    updated_at: note.updated_at, is_pinned: note.is_pinned,
    is_locked: false, is_shared: false,
    labels: (note.labels || []).map(({ id, name }) => ({ id, name })),
    attachments_count: note.attachments_count || 0,
  };
}
export async function readSnapshot(userId) {
  if (userId == null) return null;
  const key = String(userId);
  return db.transaction('r', db.snapshots, db.pending, async () => {
    const snapshot = await db.snapshots.get(key);
    if (!snapshot) return null;
    const rows = await db.pending.where('userId').equals(key).toArray();
    const ids = new Set(rows.map(row => row.id));
    return {...snapshot, notes:[...snapshot.notes.filter(note => !ids.has(note.id)), ...rows.filter(row => row.note).map(row => safeNote(row.note))]};
  });
}
export async function storeSnapshot(userId, notes) {
  if (userId == null) return;
  const key = String(userId);
  await exclusive(key, () => db.transaction('rw', db.snapshots, db.pending, async () => {
    const rows = await db.pending.where('userId').equals(key).toArray();
    const ids = new Set(rows.map(row => row.id));
    const merged = notes.filter(note => cacheable(note, key) && !ids.has(note.id)).map(safeNote);
    for (const row of rows) if (row.note) merged.push(safeNote(row.note));
    await db.snapshots.put({ userId: key, savedAt: Date.now(), notes: merged });
  }));
}
export async function cacheChange(userId, id, note = null) {
  if (userId == null) return;
  const key = String(userId);
  await exclusive(key, () => db.transaction('rw', db.snapshots, db.pending, async () => {
    if (await db.pending.get([key, id])) return;
    const snapshot = await db.snapshots.get(key);
    if (!snapshot) return; // Never treat an incomplete list as a full snapshot.
    const notes = snapshot.notes.filter(item => item.id !== id);
    if (note && cacheable(note, key)) notes.push(safeNote(note));
    await db.snapshots.put({ userId: key, notes, savedAt: Date.now() });
  }));
}

// Version 2 retains the existing snapshots and adds one pending row per note.
db.version(2).stores({ snapshots: 'userId', pending: '[userId+id], userId' });
const keyOf = userId => String(userId);
const exclusive = (userId, fn) => navigator.locks
  ? navigator.locks.request('member-b-sync-' + keyOf(userId), fn)
  : Promise.reject(new Error('This browser does not support safe offline editing.'));
export const pendingCount = userId => db.pending.where('userId').equals(keyOf(userId)).count();

export async function queueChange(userId, kind, original, draft) {
  const key = keyOf(userId);
  return exclusive(key, () => db.transaction('rw', db.snapshots, db.pending, async () => {
    const snapshot = await db.snapshots.get(key);
    if (!snapshot) throw new Error('Open My Notes online first.');
    const id = original?.id ?? 'local-' + crypto.randomUUID();
    const prior = await db.pending.get([key, id]);
    const current = snapshot.notes.find(n => n.id === id);
    if (original && (!current || !cacheable(current, key))) throw new Error('Offline note unavailable.');
    if (prior?.conflict) throw new Error('Resolve this sync conflict before editing the note.');
    if (prior?.uncertain) throw new Error('Resolve the interrupted upload before editing this note.');
    const now = new Date().toISOString();
    const base = prior ? prior.base : (original?.updated_at && cacheable(original, key) ? safeNote(original) : current || null);
    let note = (prior?.note || (original?.updated_at && cacheable(original,key) ? safeNote(original) : current)) || { id, user_id: userId, title: '', content: '', color: null, pinned_at: null, is_pinned: false, is_locked: false, is_shared: false, labels: [], attachments_count: 0, created_at: now, updated_at: now };
    if (kind === 'save') note = { ...note, ...draft, updated_at: now };
    if (kind === 'pin') note = { ...note, is_pinned: !note.is_pinned, pinned_at: note.is_pinned ? null : now, updated_at: now };
    if (kind === 'delete') note = null;
    if (!base && !note) await db.pending.delete([key, id]);
    else await db.pending.put({ userId: key, id, base, note, uncertain: false });
    const notes = snapshot.notes.filter(n => n.id !== id);
    if (note) notes.push(note);
    await db.snapshots.put({ ...snapshot, notes, savedAt: Date.now() });
    return { note, notes };
  }));
}

const sameText = (a, b) => a.title === b.title && a.content === b.content;
const sameVersion = (a, b) => new Date(a.updated_at).getTime() === new Date(b.updated_at).getTime() && sameText(a,b) && a.is_pinned === b.is_pinned;
export async function readConflict(userId) {
  const rows = await db.pending.where('userId').equals(keyOf(userId)).toArray();
  return rows.find(row => row.conflict) || null;
}
async function markConflict(key, id, server) {
  await db.pending.update([key,id], { conflict: { server: server ? safeNote(server) : null } });
  throw new Error('Sync conflict detected. Your offline changes are retained.');
}
// Resolve locally first. The next sync still checks the observed server version atomically.
export async function resolveConflict(userId, id, choice, verifyAccount) {
  const key = keyOf(userId);
  return exclusive(key, async () => {
    await verifyAccount();
    await db.transaction('rw', db.pending, db.snapshots, async () => {
      const row = await db.pending.get([key,id]);
      if (!row?.conflict || row.uncertain) throw new Error('Conflict is no longer available. Retry connection.');
      const server = row.conflict.server;
      const snap = await db.snapshots.get(key);
      if (!snap) throw new Error('Offline snapshot unavailable.');
      const notes = snap.notes.filter(n => n.id !== id);
      if (choice === 'server') {
        if (server) notes.push(server);
        await db.pending.delete([key,id]);
      } else if (choice === 'mine' && server) {
        if (row.note) notes.push(row.note);
        await db.pending.put({...row, base:server, conflict:null});
      } else if (choice === 'both' && row.note) {
        const newId = 'local-' + crypto.randomUUID();
        const copy = {...row.note, id:newId, labels:[], attachments_count:0};
        if (server) notes.push(server);
        notes.push(copy);
        await db.pending.put({userId:key,id:newId,base:null,note:copy,uncertain:false});
        await db.pending.delete([key,id]);
      } else throw new Error('Invalid conflict choice.');
      await db.snapshots.put({...snap,notes,savedAt:Date.now()});
    });
  });
}
// Keep pending changes on failure. A potentially committed POST must not be retried blindly.
export async function syncPending(userId, api, verifyAccount) {
  const key = keyOf(userId);
  return exclusive(key, async () => {
    const rows = await db.pending.where('userId').equals(key).toArray();
    for (const row of rows) {
      await verifyAccount();
      if (row.conflict) throw new Error('Sync conflict detected. Choose a version to continue.');
      if (row.uncertain) throw new Error('A previous create may have reached the server. Check the online notes before retrying; pending draft retained.');
      let base = row.base;
      const desired = row.note;
      let id = row.id;
      if (!base) {
        await db.pending.update([key, id], { uncertain: true });
        let created;
        try { created = await api('post', '', { title: desired.title, content: desired.content }); }
        catch (err) {
          // Definite validation/auth refusal: safe to try again after fixing it.
          if ([400,401,403,422].includes(err.response?.status)) await db.pending.update([key,id], { uncertain:false });
          throw err;
        }
        if (!created || !cacheable(created, key)) throw new Error('Unexpected create response; draft retained.');
        const oldId = id;
        id = created.id; base = safeNote(created);
        await db.transaction('rw', db.pending, db.snapshots, async () => {
          await db.pending.delete([key, oldId]);
          await db.pending.put({ userId:key, id, base, note:{...desired,id}, uncertain:false });
          const snap = await db.snapshots.get(key);
          if (snap) await db.snapshots.put({...snap, notes:snap.notes.map(n => n.id === oldId ? {...n,id} : n)});
        });
      }
      const server = await api('get', `/${id}`).catch(err => {
        if (err.response?.status === 404) return null;
        throw err;
      });
      if (server && !cacheable(server, key)) throw new Error('Note is now locked, shared or unavailable. Pending change retained.');
      if ((!server && desired) || (server && !sameVersion(server, base))) await markConflict(key,id,server);
      let finalNote = server;
      if (server && (!desired || !sameText(server,desired) || server.is_pinned !== desired.is_pinned)) {
        try {
          finalNote = await api('put', `/${id}/offline-sync`, {
            expected: { updated_at:base.updated_at, title:base.title, content:base.content, is_pinned:base.is_pinned },
            desired: desired ? {title:desired.title,content:desired.content,is_pinned:desired.is_pinned} : null
          });
        } catch (err) {
          if ([409,404].includes(err.response?.status)) {
            const latest = await api('get', `/${id}`).catch(e => { if (e.response?.status === 404) return null; throw e; });
            if (latest && !cacheable(latest,key)) throw new Error('Note is no longer available for offline editing. Draft retained.');
            await markConflict(key,id,latest);
          }
          throw err;
        }
      }
      await db.transaction('rw', db.pending, db.snapshots, async () => {
        const snap = await db.snapshots.get(key);
        if (snap) {
          const notes = snap.notes.filter(n => n.id !== id);
          if (desired && finalNote && cacheable(finalNote,key)) notes.push(safeNote(finalNote));
          await db.snapshots.put({...snap, notes, savedAt:Date.now()});
        }
        await db.pending.delete([key,id]);
      });
    }
  });
}
