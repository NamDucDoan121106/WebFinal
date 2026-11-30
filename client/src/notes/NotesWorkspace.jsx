import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useNoteFilters } from "../layout/noteFiltersContext.js";
import { useNoteSecurity } from "../security/noteSecurityContext.js";
import { clearUnlockToken } from "../security/unlockStore.js";
import ConfirmDialog from "../ui/ConfirmDialog.jsx";
import NoteLockControls from "../security/NoteLockControls.jsx";
import ShareDialog from "../sharing/ShareDialog.jsx";
import AISummaryPanel from "../ai/AISummaryPanel.jsx";
import useNoteRealtime from "../realtime/useNoteRealtime.js";
import PresenceBar from "../realtime/PresenceBar.jsx";
import OrbitHero, { OrbitStarfield } from "../ui/OrbitHero.jsx"; // Orbit visual layer
import NoteLabelPicker from "../labels/NoteLabelPicker.jsx";
import NoteStatusIcons from "./NoteStatusIcons.jsx";
import { useAuth } from "../auth/AuthContext.jsx";
import { userApi } from "../api/user.api.js";
import http from "../api/http.js";
import "./notes.css";
import "./note-card-contrast.css"; // Note Card contrast v2
import {
  readSnapshot,
  storeSnapshot,
  cacheChange,
  queueChange,
  pendingCount,
  syncPending,
  readConflict,
  resolveConflict,
} from "./offline-cache.js";

const message = (err) =>
  err.response?.data?.message || err.message || "Something went wrong.";
const api = async (method, path = "", data) => {
  const res = await http({ method, url: "/notes" + path, data });
  if (!res.data.success) throw new Error(res.data.message || "Request failed.");
  return res.data.data;
};
async function verifyAccount(userId) {
  const response = await http.get("/auth/me");
  const data = response.data?.data;
  const current = data?.user ?? data ?? response.data?.user;
  if (!response.data?.success || String(current?.id) !== String(userId)) {
    const error = new Error(
      "Account changed or session could not be verified. Sign in to the original account.",
    );
    error.response = { status: 401 };
    throw error;
  }
}

const valid = (d) =>
  d.title.trim() &&
  d.content.trim() &&
  new TextEncoder().encode(d.content).length <= 65535;
const equal = (a, b) => a.title === b.title && a.content === b.content;
const byDate = (a, b) =>
  Number(new Date(b.pinned_at || 0)) - Number(new Date(a.pinned_at || 0)) ||
  Number(new Date(b.updated_at)) - Number(new Date(a.updated_at)) ||
  b.id - a.id;

function NoteEditor({
  user,
  initial,
  onSaved,
  onCreated,
  onClose,
  offline = false,
  localMode = false,
  onLocalSave,
}) {
  const empty = { title: "", content: "" };
  const start = initial
    ? { title: initial.title, content: initial.content ?? "" }
    : empty;
  const [draft, setDraft] = useState(start);
  const [status, setStatus] = useState(
    initial
      ? localMode
        ? "Saved on device"
        : "Saved"
      : "Enter a title and content",
  );
  const [closing, setClosing] = useState(false);
  const [attachments, setAttachments] = useState(initial?.attachments ?? []);
  const [fileBusy, setFileBusy] = useState(false);
  const fileBusyRef = useRef(false);
  const [fileError, setFileError] = useState("");
  const latest = useRef(start);
  const saved = useRef(start);
  const id = useRef(initial?.id ?? null);
  const inFlight = useRef(null);
  const timer = useRef(null);
  const [note, setNote] = useState(initial);
  const [shareOpen, setShareOpen] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      clearTimeout(timer.current);
    };
  }, []);
  const live = useNoteRealtime(note?.id, {
    enabled: !localMode && !offline && Boolean(note?.id),
    onRemoteUpdate: ({ title, content, updated_at }) => {
      if (inFlight.current || !equal(latest.current, saved.current)) return;
      const next = { title, content };
      latest.current = next;
      saved.current = next;
      setDraft(next);
      if (note) {
        const updated = { ...note, ...next, updated_at };
        setNote(updated);
        onSaved(updated);
      }
      setStatus("Saved — updated remotely");
    },
  });
  const readOnly = note?.role === "read" || live.readOnly;
  const owner = !note || note.is_owner === true;
  const dirty = !equal(draft, saved.current);
  function updateMetadata(patch) {
    setNote((n) => {
      return n ? { ...n, ...patch } : n;
    });
    if (note) onSaved({ ...note, ...saved.current, ...patch });
  }
  async function refreshMetadata(patch) {
    updateMetadata(patch);
    try {
      const fresh = await api("get", `/${id.current}`);
      setNote(fresh);
      onSaved(fresh);
    } catch (err) {
      setSafeStatus(message(err));
    }
  }
  const setSafeStatus = (value) => {
    if (active.current) setStatus(value);
  };
  function save() {
    if (readOnly) return Promise.resolve(equal(latest.current, saved.current));
    if (inFlight.current) return inFlight.current;
    if (!localMode && (offline || !navigator.onLine)) {
      setSafeStatus("Offline: reconnect to save this open online editor.");
      return Promise.resolve(false);
    }
    const snapshot = { ...latest.current };
    if (!valid(snapshot)) {
      setSafeStatus(
        "Title and content are required (content max 65,535 bytes).",
      );
      return Promise.resolve(false);
    }
    if (id.current !== null && equal(snapshot, saved.current)) {
      setSafeStatus(localMode ? "Saved on device" : "Saved");
      return Promise.resolve(true);
    }
    setSafeStatus("Saving…");
    const task = (async () => {
      try {
        const creating = id.current === null;
        const note = localMode
          ? await onLocalSave(id.current, snapshot)
          : await api(
              id.current === null ? "post" : "put",
              id.current === null ? "" : `/${id.current}`,
              snapshot,
            );
        id.current = note.id;
        if (creating && active.current) onCreated?.(note);
        saved.current = snapshot;
        if (active.current && !localMode) {
          setNote(note);
          onSaved(note);
        }
        setSafeStatus(
          equal(latest.current, snapshot)
            ? localMode
              ? "Saved on device – pending sync"
              : "Saved"
            : "Waiting to save…",
        );
        return true;
      } catch (err) {
        setSafeStatus("Not saved: " + message(err));
        return false;
      } finally {
        inFlight.current = null;
      }
    })();
    inFlight.current = task;
    return task;
  }
  async function flush() {
    if (inFlight.current && !(await inFlight.current)) return false;
    if (id.current !== null && equal(latest.current, saved.current))
      return true;
    return save();
  }
  function edit(field, value) {
    if (readOnly) return;
    latest.current = { ...latest.current, [field]: value };
    setDraft(latest.current);
    clearTimeout(timer.current);
    if (!valid(latest.current)) {
      setStatus("Title and content are required.");
      return;
    }
    if (!localMode && !offline && note?.id)
      live.sendEdit(latest.current.title, latest.current.content);
    setStatus("Waiting to save…");
    timer.current = setTimeout(() => {
      void flush();
    }, 800);
  }
  async function close() {
    if (closing || fileBusyRef.current) return;
    setClosing(true);
    clearTimeout(timer.current);
    try {
      if (inFlight.current && !(await inFlight.current)) return;
      if (equal(latest.current, saved.current)) {
        if (note?.is_locked) clearUnlockToken(note.id);
        onClose();
        return;
      }
      if (!valid(latest.current)) {
        if (window.confirm("Discard unsaved changes?")) onClose();
        return;
      }
      if (await flush()) {
        if (note?.is_locked) clearUnlockToken(note.id);
        onClose();
      }
    } finally {
      if (active.current) setClosing(false);
    }
  }
  async function changeFiles(action) {
    if (fileBusyRef.current || closing) return;
    fileBusyRef.current = true;
    setFileBusy(true);
    setFileError("");
    clearTimeout(timer.current);
    try {
      if (!(await flush()) || id.current === null)
        throw new Error(
          "Enter a title and content first, then wait for the note to save.",
        );
      const note = await action(id.current);
      if (active.current) {
        setAttachments(note.attachments ?? []);
        setNote(note);
        onSaved(note);
      }
    } catch (err) {
      if (active.current) setFileError(message(err));
    } finally {
      fileBusyRef.current = false;
      if (active.current) setFileBusy(false);
    }
  }
  function selectFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    if (files.length > 5 || files.some((f) => f.size > 10 * 1024 * 1024)) {
      setFileError("Choose at most 5 files, each no larger than 10 MB.");
      return;
    }
    const data = new FormData();
    files.forEach((file) => data.append("files", file));
    void changeFiles(async (noteId) => {
      const response = await http.post(`/notes/${noteId}/attachments`, data, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 330000,
      });
      if (!response.data.success)
        throw new Error(response.data.message || "Upload failed.");
      return response.data.data;
    });
  }
  function removeFile(file) {
    if (window.confirm(`Remove attachment "${file.file_name}"?`))
      void changeFiles((noteId) =>
        api("delete", `/${noteId}/attachments/${file.id}`),
      );
  }
  const formatSize = (bytes) =>
    bytes >= 1048576
      ? `${(bytes / 1048576).toFixed(1)} MB`
      : `${Math.max(0.1, bytes / 1024).toFixed(1)} KB`;
  return (
    <section
      className="nb-dialog nb-editor-page"
      aria-labelledby="nb-editor-title"
    >
      <div className="nb-toolbar">
        <h2 id="nb-editor-title">{initial ? "Edit note" : "New note"}</h2>
        <button
          type="button"
          onClick={close}
          disabled={closing || fileBusy}
          aria-label="Close editor"
        >
          ×
        </button>
      </div>
      {!localMode && note?.id && (
        <PresenceBar
          users={live.users}
          connected={live.connected}
          currentUserId={user.id}
        />
      )}
      {readOnly && <p role="status">Read-only access</p>}
      <label>
        Title
        <input
          autoFocus
          value={draft.title}
          maxLength={255}
          disabled={readOnly || closing || fileBusy || (offline && !localMode)}
          onChange={(e) => edit("title", e.target.value)}
        />
      </label>
      <label>
        Content
        <textarea
          value={draft.content}
          rows={8}
          disabled={readOnly || closing || fileBusy || (offline && !localMode)}
          onChange={(e) => edit("content", e.target.value)}
        />
      </label>
      <p role="status" className="nb-status">
        {status}
      </p>
      {localMode ? (
        <p role="status">
          Changes are saved locally and synced after reconnecting and closing
          this editor. Attachments require a connection.
        </p>
      ) : (
        offline && (
          <p role="alert">Offline. Reconnect to save this open editor.</p>
        )
      )}
      {!localMode && (
        <section aria-label="Attachments" className="nb-attachments">
          <h3>Attachments</h3>
          <label>
            Attach images, videos or files (up to 5 at a time, 10 MB each)
            <input
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.mp4,.webm,.pdf,.txt,.docx,.xlsx,.pptx"
              disabled={
                !owner || closing || fileBusy || offline || !valid(draft)
              }
              onChange={selectFiles}
            />
          </label>
          {fileBusy && <p role="status">Processing attachments…</p>}
          {fileError && (
            <p role="alert" className="nb-error">
              {fileError}
            </p>
          )}
          {!attachments.length && <p>No attachments yet.</p>}
          {attachments.map((file) => (
            <article
              key={file.id}
              style={{
                borderTop: "1px solid var(--account-border, #dbe2ea)",
                padding: "12px 0",
                overflowWrap: "anywhere",
              }}
            >
              {file.mime_type.startsWith("image/") && (
                <img
                  src={file.file_url}
                  alt={file.file_name}
                  loading="lazy"
                  style={{
                    maxWidth: "100%",
                    maxHeight: 200,
                    objectFit: "contain",
                  }}
                />
              )}
              {file.mime_type.startsWith("video/") && (
                <video
                  src={file.file_url}
                  controls
                  preload="metadata"
                  style={{ width: "100%", maxHeight: 220 }}
                />
              )}
              <p>
                {file.file_name} · {formatSize(file.size)}
              </p>
              <div className="nb-toolbar">
                <a
                  href={file.download_url || file.file_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Download
                </a>
                <button
                  type="button"
                  disabled={!owner || closing || fileBusy || offline}
                  onClick={() => removeFile(file)}
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
      {!localMode && !offline && note?.id && (
        <>
          {note.is_owner && !dirty && (
            <>
              <NoteLabelPicker
                noteId={note.id}
                selectedLabels={note.labels}
                onLabelsChange={(labels) => void refreshMetadata({ labels })}
              />
              <div className="nb-editor-tools">
                <NoteLockControls
                  noteId={note.id}
                  noteTitle={draft.title}
                  isLocked={note.is_locked}
                  onChange={(locked) =>
                    void refreshMetadata({ is_locked: locked })
                  }
                />
                <button type="button" onClick={() => setShareOpen(true)}>
                  👥 Share
                </button>
              </div>
              <ShareDialog
                open={shareOpen}
                noteId={note.id}
                noteTitle={draft.title}
                onClose={() => setShareOpen(false)}
                onSharesChange={(count) =>
                  void refreshMetadata({ is_shared: count > 0 })
                }
              />
            </>
          )}
          <AISummaryPanel noteId={note.id} disabled={dirty} />
        </>
      )}
      <div className="nb-editor-footer">
        <button type="button" onClick={close} disabled={closing || fileBusy}>
          Close
        </button>
      </div>
    </section>
  );
}

// Select accessible ink from the actual note background, not the app theme.
function noteCardAppearance(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color || "")) return null;
  const channels = color
    .slice(1)
    .match(/../g)
    .map((hex) => {
      const value = parseInt(hex, 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });
  const luminance =
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  const darkInkContrast = (luminance + 0.05) / (0.009189219 + 0.05); // #111827
  const whiteContrast = 1.05 / (luminance + 0.05);
  const ink =
    darkInkContrast >= 4.5
      ? "#111827"
      : whiteContrast >= 4.5
        ? "#ffffff"
        : "#000000";
  return { ink, tone: ink === "#ffffff" ? "dark" : "light" };
}

function NoteCard({ note, busy, offline, onOpen, onPin, onDelete }) {
  const appearance = noteCardAppearance(note.color);
  return (
    <article
      className={`nb-card nb-card-contrast-v2 tone-${note.is_locked ? "locked" : note.is_pinned ? "pinned" : note.is_shared ? "shared" : "normal"}${appearance ? ` nb-card-colored nb-card-${appearance.tone}` : ""}`}
      style={
        appearance
          ? {
              backgroundColor: note.color,
              color: appearance.ink,
              "--card-v2-ink": appearance.ink,
              "--note-card-ink": appearance.ink,
            }
          : undefined
      }
    >
      <button
        className="nb-note-body"
        type="button"
        onClick={() => onOpen(note)}
        disabled={busy}
      >
        <strong>{note.title}</strong>
        <span className="nb-content">
          {note.is_locked ? "Locked note" : note.content}
        </span>
        <span className="nb-labels">
          {note.labels?.map((l) => (
            <span key={l.id}>{l.name}</span>
          ))}
        </span>
      </button>
      <div className="nb-toolbar nb-card-actions">
        <span className="nb-icons">
          <NoteStatusIcons note={note} />
          {note.attachments_count > 0 && (
            <span title="Attachments">📎 {note.attachments_count}</span>
          )}
        </span>
        <div>
          <button
            type="button"
            disabled={busy || (offline && (note.is_locked || note.is_shared))}
            onClick={() => onPin(note)}
          >
            {note.is_pinned ? "Unpin" : "Pin"}
          </button>
          <button
            type="button"
            disabled={busy || (offline && (note.is_locked || note.is_shared))}
            className="nb-danger"
            onClick={() => onDelete(note)}
          >
            Delete
          </button>
        </div>
      </div>
    </article>
  );
}

export default function NotesWorkspace({ offlineOnly = false }) {
  const { user, refresh } = useAuth();
  return user?.id != null ? (
    <AccountNotes
      key={user.id}
      user={user}
      refresh={refresh}
      offlineOnly={offlineOnly}
    />
  ) : null;
}

function ConflictDialog({ row, busy, error, onChoose, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  const server = row.conflict.server;
  const version = (label, note, fallback) => (
    <div className="nb-conflict-version">
      <h3>{label}</h3>
      {note ? (
        <>
          <strong>{note.title}</strong>
          <p>{note.content}</p>
          <small>{note.is_pinned ? "Pinned" : "Not pinned"}</small>
        </>
      ) : (
        <p>{fallback}</p>
      )}
    </div>
  );
  return (
    <dialog
      ref={dialog}
      className="nb-dialog nb-conflict-dialog"
      aria-labelledby="nb-conflict-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="nb-conflict-title">Sync conflict detected</h2>
      <p>
        The server note changed while you were offline. Your local change is
        still saved.
      </p>
      <div className="nb-conflict-versions">
        {version("Your offline version", row.note, "Requested deletion")}
        {version("Server version", server, "Note not available on the server")}
      </div>
      {error && (
        <p role="alert" className="nb-error">
          {error}
        </p>
      )}
      <div className="nb-conflict-actions">
        {server && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onChoose("mine")}
          >
            {row.note ? "Keep my version" : "Keep my deletion"}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => onChoose("server")}
        >
          Keep server version
        </button>
        {row.note && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onChoose("both")}
          >
            {server ? "Keep both versions" : "Save my version as a new note"}
          </button>
        )}
        <button type="button" disabled={busy} onClick={onClose}>
          Decide later
        </button>
      </div>
      {row.note && (
        <small>
          Copies include note text and pin state, not attachments or labels.
        </small>
      )}
    </dialog>
  );
}

function AccountNotes({ user, refresh, offlineOnly }) {
  const navigate = useNavigate();
  const { id: routeId } = useParams();
  const { keyword, labelIds } = useNoteFilters();
  const { ensureUnlocked } = useNoteSecurity();
  const filterQuery = new URLSearchParams({
    q: keyword || "",
    labels: labelIds.join(","),
  }).toString();
  const [query, setQuery] = useState(filterQuery);
  useEffect(() => {
    const t = setTimeout(() => setQuery(filterQuery), 300);
    return () => clearTimeout(t);
  }, [filterQuery]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [notes, setNotes] = useState([]);
  const createdNote = useRef(null);
  const [launchedId, setLaunchedId] = useState(null);
  useEffect(() => {
    if (launchedId === null) return undefined;
    const timer = setTimeout(() => setLaunchedId(null), 2200);
    return () => clearTimeout(timer);
  }, [launchedId]);
  const [mode, setMode] = useState(
    user?.preferences?.view_mode === "list" ? "list" : "grid",
  );
  const [editor, setEditor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [offline, setOffline] = useState(offlineOnly || !navigator.onLine);
  const [cacheWarning, setCacheWarning] = useState("");
  const [pending, setPending] = useState(0);
  const [conflict, setConflict] = useState(null);
  const [showConflict, setShowConflict] = useState(false);
  const [canWriteLocal, setCanWriteLocal] = useState(false);
  const [networkAvailable, setNetworkAvailable] = useState(navigator.onLine);
  const reconnectAttempted = useRef(false);
  const [reconnecting, setReconnecting] = useState(false);
  const editorRef = useRef(null);
  editorRef.current = editor;
  useEffect(() => {
    const disconnected = () => {
      setNetworkAvailable(false);
      reconnectAttempted.current = false;
      setOffline(true);
      setReload((n) => n + 1);
    };
    const connected = () => {
      setNetworkAvailable(true);
      if (offlineOnly || editorRef.current?.local) return;
      setOffline(false);
      setReload((n) => n + 1);
    };
    window.addEventListener("offline", disconnected);
    window.addEventListener("online", connected);
    return () => {
      window.removeEventListener("offline", disconnected);
      window.removeEventListener("online", connected);
    };
  }, [offlineOnly]);
  useEffect(() => {
    // Reauthenticate only after the offline editor is closed and its draft saved.
    if (
      offlineOnly &&
      networkAvailable &&
      !editor &&
      !busy &&
      !loading &&
      !reconnectAttempted.current
    ) {
      reconnectAttempted.current = true;
      setReconnecting(true);
      void refresh().finally(() => setReconnecting(false));
    }
  }, [offlineOnly, networkAvailable, editor, busy, loading, refresh]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    setError("");
    setCacheWarning("");
    async function fromCache() {
      try {
        const snapshot = await readSnapshot(user.id);
        if (!active) return;
        setNotes(snapshot?.notes || []);
        setOffline(true);
        setCanWriteLocal(Boolean(snapshot));
        setPending(await pendingCount(user.id));
        const found = await readConflict(user.id);
        if (active) {
          setConflict(found);
          setShowConflict(Boolean(found && navigator.onLine && !offlineOnly));
        }
        if (!snapshot)
          setCacheWarning(
            "No offline copy yet. Open My Notes while online first.",
          );
      } catch {
        if (active) {
          setNotes([]);
          setOffline(true);
          setCacheWarning("Offline storage is unavailable in this browser.");
        }
      }
    }
    async function load() {
      try {
        if (offlineOnly || !navigator.onLine) {
          await fromCache();
          return;
        }
        if (await pendingCount(user.id)) {
          try {
            await syncPending(user.id, api, () => verifyAccount(user.id));
          } catch (err) {
            if ([401, 403].includes(err.response?.status)) throw err;
            await fromCache();
            if (active) setError("Sync paused: " + message(err));
            return;
          }
        }
        const data = await api("get");
        if (!active) return;
        try {
          await storeSnapshot(user.id, data);
          if (await pendingCount(user.id)) {
            await fromCache();
            return;
          }
          setCanWriteLocal(true);
        } catch {
          if (active) setCacheWarning("Could not save an offline copy.");
        }
        const visible =
          new URLSearchParams(query).get("q") ||
          new URLSearchParams(query).get("labels")
            ? await api("get", `?${query}`)
            : data;
        if (active) {
          setNotes(visible);
          setOffline(false);
          setPending(0);
          setConflict(null);
          setShowConflict(false);
        }
      } catch (err) {
        if (!active) return;
        // Never fall back to local notes when the server rejects authentication.
        if (!err.response && (err.request || !navigator.onLine))
          await fromCache();
        else {
          setNotes([]);
          setFailed(true);
          setError(message(err));
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [user.id, reload, offlineOnly, query]);
  useEffect(() => {
    setMode(user?.preferences?.view_mode === "list" ? "list" : "grid");
  }, [user?.preferences?.view_mode]);
  function upsert(note) {
    if (String(note.user_id) === String(user.id))
      setNotes((old) => [
        ...old.filter((n) => n.id !== note.id),
        { ...note, content: note.is_locked ? null : note.content },
      ]);
    void cacheChange(user.id, note.id, note).catch(() =>
      setCacheWarning("Could not update the offline copy."),
    );
  }
  async function run(action) {
    if (busy || reconnecting) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  async function localChange(kind, original, draft) {
    const result = await queueChange(user.id, kind, original, draft);
    setNotes(result.notes);
    setPending(await pendingCount(user.id));
    return result.note;
  }
  function closeEditor() {
    if (createdNote.current !== null) {
      setLaunchedId(createdNote.current);
      createdNote.current = null;
    }
    setEditor(null);
    if (routeId) navigate("/", { replace: true });
    if (navigator.onLine && !offlineOnly) setReload((n) => n + 1);
  }
  const changeMode = (next) => {
    if (offline) {
      setMode(next);
      return;
    }
    return run(async () => {
      await userApi.updatePreferences({ view_mode: next });
      setMode(next);
      await refresh();
    });
  };
  async function fetchDetail(id, hint) {
    try {
      return await api("get", `/${id}`);
    } catch (err) {
      if (err.response?.status !== 423) throw err;
      if (
        !(await ensureUnlocked({
          id: Number(id),
          title: hint?.title || "Protected note",
          is_locked: true,
        }))
      )
        return null;
      return api("get", `/${id}`);
    }
  }
  useEffect(() => {
    if (!routeId) {
      setEditor((current) =>
        current?.note && !current.local ? null : current,
      );
      return;
    }
    if (offlineOnly || !navigator.onLine) {
      let active = true;
      void readSnapshot(user.id)
        .then((snapshot) => {
          const note = snapshot?.notes.find(
            (n) => String(n.id) === String(routeId),
          );
          if (active && note && !note.is_locked && !note.is_shared)
            setEditor({ note, local: true });
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
    let active = true;
    setEditor(null);
    setError("");
    (async () => {
      try {
        const note = await fetchDetail(routeId);
        if (!active) return;
        if (note) setEditor({ note });
        else navigate("/", { replace: true });
      } catch (err) {
        if (active) setError(message(err));
      }
    })();
    return () => {
      active = false;
    };
    // Opening is driven by route identity, not by list reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId, offlineOnly, user.id]);
  const open = (note) => {
    if (offline || !navigator.onLine) {
      if (!note.is_locked && !note.is_shared) setEditor({ note, local: true });
      return;
    }
    return run(async () => {
      if (await ensureUnlocked(note)) navigate(`/notes/${note.id}`);
    });
  };
  async function withUnlock(note, action) {
    if (!(await ensureUnlocked(note))) return;
    try {
      return await action();
    } catch (err) {
      if (err.response?.status !== 423) throw err;
      if (await ensureUnlocked({ ...note, is_locked: true })) return action();
    }
  }
  const pin = (note) =>
    run(async () => {
      if (offline || !navigator.onLine) await localChange("pin", note);
      else
        await withUnlock(note, async () =>
          upsert(
            await api("put", `/${note.id}/pin`, { is_pinned: !note.is_pinned }),
          ),
        );
    });
  const remove = (note) =>
    run(async () => {
      if (offline || !navigator.onLine || (await ensureUnlocked(note)))
        setDeleteTarget(note);
    });
  const confirmDelete = () =>
    run(async () => {
      const note = deleteTarget;
      if (!note) return;
      if (offline || !navigator.onLine) await localChange("delete", note);
      else {
        setDeleteTarget(null);
        await withUnlock(note, async () => {
          await api("delete", `/${note.id}`);
          setNotes((old) => old.filter((n) => n.id !== note.id));
          await cacheChange(user.id, note.id);
        });
      }
      setDeleteTarget(null);
    });
  async function chooseConflict(choice) {
    if (!conflict || offlineOnly || !navigator.onLine) return;
    if (
      choice === "server" &&
      !window.confirm("Discard the offline change and keep the server version?")
    )
      return;
    if (
      choice === "mine" &&
      !window.confirm(
        conflict.note
          ? "Replace the server text with your offline version?"
          : "Delete the server note?",
      )
    )
      return;
    await run(async () => {
      await resolveConflict(user.id, conflict.id, choice, () =>
        verifyAccount(user.id),
      );
      setShowConflict(false);
      setConflict(null);
      setReload((n) => n + 1);
    });
  }
  const sorted = [...notes]
    .filter(
      (n) =>
        !offline ||
        ((!keyword ||
          `${n.title} ${n.content || ""}`
            .toLowerCase()
            .includes(keyword.toLowerCase())) &&
          (!labelIds.length || n.labels?.some((l) => labelIds.includes(l.id)))),
    )
    .sort(byDate);
  const section = (title, items) =>
    items.length ? (
      <section className="nb-section">
        <h3>{title}</h3>
        <div className={`nb-items nb-${mode}`}>
          {items.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              busy={busy || loading || reconnecting || conflict?.id === note.id}
              offline={offline}
              onOpen={open}
              onPin={pin}
              onDelete={remove}
            />
          ))}
        </div>
      </section>
    ) : null;
  return (
    <section id="notes" className="nb-workspace" aria-label="My notes">
      <OrbitStarfield />
      <div className="nb-toolbar nb-toolbar-hero">
        <div>
          <h2>My Notes</h2>
          <p>Manage your personal notes.</p>
        </div>
        <div className="nb-actions">
          <button
            type="button"
            aria-pressed={mode === "grid"}
            disabled={busy}
            onClick={() => changeMode("grid")}
          >
            Grid
          </button>
          <button
            type="button"
            aria-pressed={mode === "list"}
            disabled={busy}
            onClick={() => changeMode("list")}
          >
            List
          </button>
          <button
            type="button"
            className="nb-primary"
            disabled={
              !!editor ||
              busy ||
              loading ||
              reconnecting ||
              failed ||
              (offline && !canWriteLocal)
            }
            onClick={() => {
              createdNote.current = null;
              setEditor({ note: null, local: offline || !navigator.onLine });
            }}
          >
            + New note
          </button>
        </div>
        <OrbitHero
          notes={sorted}
          launchedId={launchedId}
          onOpen={open}
          offline={offline}
          disabled={
            !!editor || busy || loading || reconnecting || failed || !!conflict
          }
        />
      </div>
      {offline && (
        <p
          role="status"
          style={{
            padding: "12px",
            border: "1px solid #d97706",
            borderRadius: 8,
          }}
        >
          Đang offline / sync paused – changes saved on this device. Pending:{" "}
          {pending}.{" "}
          <button
            type="button"
            disabled={
              loading ||
              busy ||
              reconnecting ||
              !!editor ||
              (offlineOnly && !networkAvailable)
            }
            onClick={() => {
              if (offlineOnly) {
                setReconnecting(true);
                void refresh().finally(() => setReconnecting(false));
              } else setReload((n) => n + 1);
            }}
          >
            {reconnecting ? "Verifying account…" : "Retry connection"}
          </button>
        </p>
      )}
      {conflict && (
        <div className="nb-conflict-banner" role="alert">
          <strong>Sync conflict detected</strong>
          <p>Your offline change is retained. Choose which version to keep.</p>
          <button
            type="button"
            disabled={
              offlineOnly || !networkAvailable || busy || loading || !!editor
            }
            onClick={() => setShowConflict(true)}
          >
            Resolve conflict
          </button>
        </div>
      )}
      {showConflict && conflict && !editor && !offlineOnly && (
        <ConflictDialog
          row={conflict}
          busy={busy || loading || !networkAvailable}
          error={error}
          onChoose={chooseConflict}
          onClose={() => setShowConflict(false)}
        />
      )}
      {cacheWarning && <p role="status">{cacheWarning}</p>}
      {error && (
        <p role="alert" className="nb-error">
          {error}
        </p>
      )}
      {loading && <p role="status">Loading notes…</p>}
      {failed && (
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setError("");
            setLoading(true);
            setReload((x) => x + 1);
          }}
        >
          Try again
        </button>
      )}
      {!editor && !loading && !failed && !offline && !notes.length && (
        <div className="nb-empty">
          <strong>
            {keyword || labelIds.length ? "No matching notes" : "No notes yet"}
          </strong>
          <p>
            {keyword || labelIds.length
              ? "Try changing the search or label filter."
              : "Click + New note to create your first note."}
          </p>
        </div>
      )}
      {!editor &&
        section(
          "Pinned · inner orbit",
          sorted.filter((n) => n.is_pinned),
        )}
      {!editor &&
        section(
          "Notes · outer orbit",
          sorted.filter((n) => !n.is_pinned),
        )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete note?"
        message={`Delete "${deleteTarget?.title || ""}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
      {editor && (
        <div className="nb-editor-overlay">
          <NoteEditor
            key={editor.note?.id ?? "new"}
            user={user}
            initial={editor.note}
            offline={offline}
            localMode={!!editor.local}
            onLocalSave={(id, draft) =>
              localChange(
                "save",
                id === null
                  ? null
                  : editor.note?.id === id
                    ? editor.note
                    : { id },
                draft,
              )
            }
            onSaved={upsert}
            onCreated={(note) => {
              createdNote.current = note.id;
            }}
            onClose={closeEditor}
          />
        </div>
      )}
    </section>
  );
}
