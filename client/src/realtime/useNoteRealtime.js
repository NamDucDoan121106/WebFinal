// ==========================================
// MEMBER C - REAL-TIME EDITING HOOK
// ==========================================
//
// Member B, inside NoteEditor (only for notes that already exist):
//
//   const live = useNoteRealtime(note?.id, {
//       enabled: Boolean(note?.id),
//       onRemoteUpdate: ({ title, content }) => {
//           setTitle(title);
//           setContent(content);
//       }
//   });
//
//   // on every change of title/content:
//   live.sendEdit(title, content);   // debounced 300 ms
//
//   live.users     -> people currently in the note (PresenceBar)
//   live.role      -> "owner" | "edit" | "read"
//   live.readOnly  -> true when the user may not edit
//   live.connected -> socket status

import { useCallback, useEffect, useRef, useState } from "react";

import { getSocket } from "./socket.js";
import { getUnlockToken, subscribeUnlocks } from "../security/unlockStore.js";

const SEND_DELAY = 300;

export default function useNoteRealtime(noteId, { enabled = true, onRemoteUpdate } = {}) {
    const [connected, setConnected] = useState(false);
    const [joined, setJoined] = useState(false);
    const [users, setUsers] = useState([]);
    const [role, setRole] = useState(null);
    const [error, setError] = useState("");
    const [lastSavedAt, setLastSavedAt] = useState(null);

    const remoteRef = useRef(onRemoteUpdate);
    const timer = useRef(null);
    const pending = useRef(null);

    remoteRef.current = onRemoteUpdate;

    const id = Number(noteId);
    const active = enabled && Number.isInteger(id) && id > 0;

    // Join / re-join (after reconnect or after unlocking).
    useEffect(() => {
        if (!active) return undefined;

        const socket = getSocket();

        function join() {
            socket.emit("note:join", { noteId: id, unlockToken: getUnlockToken(id) || undefined }, ack => {
                if (ack?.ok) {
                    setJoined(true);
                    setRole(ack.role);
                    setError("");
                } else {
                    setJoined(false);
                    setError(ack?.locked ? "" : ack?.message || "Real-time editing is unavailable.");
                }
            });
        }

        function onConnect() {
            setConnected(true);
            join();
        }

        function onDisconnect() {
            setConnected(false);
            setJoined(false);
        }

        function onUpdated(payload) {
            if (payload.noteId !== id) return;

            // Do not overwrite text the user is still typing.
            if (pending.current) return;

            remoteRef.current?.(payload);
        }

        function onPresence(payload) {
            if (payload.noteId === id) setUsers(payload.users);
        }

        function onAccessChanged(payload) {
            if (payload.note_id === id) join();
        }

        socket.on("connect", onConnect);
        socket.on("disconnect", onDisconnect);
        socket.on("note:updated", onUpdated);
        socket.on("note:presence", onPresence);
        socket.on("note:access-changed", onAccessChanged);

        if (socket.connected) onConnect();

        const unsubscribe = subscribeUnlocks(() => {
            if (socket.connected) join();
        });

        return () => {
            unsubscribe();
            socket.emit("note:leave", { noteId: id });
            socket.off("connect", onConnect);
            socket.off("disconnect", onDisconnect);
            socket.off("note:updated", onUpdated);
            socket.off("note:presence", onPresence);
            socket.off("note:access-changed", onAccessChanged);

            clearTimeout(timer.current);
            pending.current = null;
            setUsers([]);
            setJoined(false);
        };
    }, [active, id]);

    const flush = useCallback(() => {
        const edit = pending.current;

        if (!edit) return;

        getSocket().emit(
            "note:edit",
            { noteId: id, ...edit, unlockToken: getUnlockToken(id) || undefined },
            ack => {
                // Clear only if nothing newer was typed meanwhile.
                if (pending.current === edit) pending.current = null;

                if (ack?.ok) {
                    setLastSavedAt(ack.updated_at);
                    setError("");
                } else {
                    setError(ack?.message || "Change could not be synced.");
                }
            }
        );
    }, [id]);

    const sendEdit = useCallback((title, content) => {
        if (!joined || role === "read") return false;

        pending.current = { title, content };

        clearTimeout(timer.current);
        timer.current = setTimeout(flush, SEND_DELAY);

        return true;
    }, [joined, role, flush]);

    return {
        connected,
        joined,
        users,
        role,
        readOnly: role === "read",
        error,
        lastSavedAt,
        sendEdit
    };
}
