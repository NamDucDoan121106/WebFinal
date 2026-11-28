// ==========================================
// MEMBER C - ASK FOR A NOTE PASSWORD FROM ANYWHERE
// ==========================================
//
// Usage (Member B, before view / edit / delete):
//
//   const { ensureUnlocked } = useNoteSecurity();
//   if (!(await ensureUnlocked(note))) return;   // user cancelled
//   openEditor(note.id);
//
// `note` needs { id, title, is_locked }.

import { createContext, useCallback, useContext, useRef, useState } from "react";

import NoteLockDialog from "./NoteLockDialog.jsx";
import { isUnlocked } from "./unlockStore.js";

const NoteSecurityContext = createContext(null);

export function NoteSecurityProvider({ children }) {
    const [request, setRequest] = useState(null);
    const resolver = useRef(null);

    const ensureUnlocked = useCallback(note => {
        if (!note?.is_locked || isUnlocked(note.id)) {
            return Promise.resolve(true);
        }

        return new Promise(resolve => {
            resolver.current = resolve;
            setRequest({ id: note.id, title: note.title });
        });
    }, []);

    function finish(result) {
        resolver.current?.(result);
        resolver.current = null;
        setRequest(null);
    }

    return (
        <NoteSecurityContext.Provider value={{ ensureUnlocked }}>
            {children}

            <NoteLockDialog
                open={Boolean(request)}
                mode="unlock"
                noteId={request?.id}
                noteTitle={request?.title}
                onSuccess={() => finish(true)}
                onClose={() => {
                    if (resolver.current) finish(false);
                }}
            />
        </NoteSecurityContext.Provider>
    );
}

export function useNoteSecurity() {
    const context = useContext(NoteSecurityContext);

    if (!context) throw new Error("useNoteSecurity must be used inside NoteSecurityProvider.");

    return context;
}
