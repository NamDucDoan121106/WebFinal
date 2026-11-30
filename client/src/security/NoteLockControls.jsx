// ==========================================
// MEMBER C - LOCK BUTTONS FOR THE NOTE EDITOR
// ==========================================
//
// <NoteLockControls
//     noteId={note.id}
//     noteTitle={note.title}
//     isLocked={note.is_locked}
//     isOwner={note.is_owner}
//     onChange={locked => setNote(n => ({ ...n, is_locked: locked }))}
// />

import { useState } from "react";

import NoteLockDialog from "./NoteLockDialog.jsx";
import { useToast } from "../ui/toastContext.js";

import "./security.css";

export default function NoteLockControls({ noteId, noteTitle, isLocked, isOwner = true, onChange }) {
    const [mode, setMode] = useState(null);
    const toast = useToast();

    // Only the owner manages the note password.
    if (!noteId || !isOwner) return null;

    return (
        <div className="lock-controls" role="group" aria-label="Note password">
            {isLocked ? (
                <>
                    <button type="button" className="ui-button ui-button-ghost" onClick={() => setMode("change")}>
                        🔑 Change password
                    </button>

                    <button type="button" className="ui-button ui-button-ghost" onClick={() => setMode("disable")}>
                        🔓 Remove lock
                    </button>
                </>
            ) : (
                <button type="button" className="ui-button ui-button-ghost" onClick={() => setMode("enable")}>
                    🔒 Lock note
                </button>
            )}

            <NoteLockDialog
                open={Boolean(mode)}
                mode={mode}
                noteId={noteId}
                noteTitle={noteTitle}
                onClose={() => setMode(null)}
                onSuccess={(data, message) => {
                    toast.success(message);
                    onChange?.(mode !== "disable");
                }}
            />
        </div>
    );
}
