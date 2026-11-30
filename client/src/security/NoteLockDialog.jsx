import { useEffect, useState } from "react";

import Modal from "../ui/Modal.jsx";
import { errorMessage } from "../ui/errorMessage.js";
import { noteSecurityApi } from "../api/note-security.api.js";
import { setUnlockToken, clearUnlockToken } from "./unlockStore.js";

import "./security.css";

const TEXT = {
    enable: {
        title: "Lock this note",
        help: "Set a password for this note only. You will need it to view, edit or delete the note.",
        submit: "Enable protection"
    },
    unlock: {
        title: "This note is locked",
        help: "Enter the note password to continue.",
        submit: "Unlock"
    },
    change: {
        title: "Change note password",
        help: "Enter the current password, then the new password twice.",
        submit: "Change password"
    },
    disable: {
        title: "Remove password protection",
        help: "Re-enter the current password to confirm. Anyone with access will be able to open the note without a password.",
        submit: "Remove protection"
    }
};

const MIN_LENGTH = 4;

function PasswordField({ label, value, onChange, autoFocus, autoComplete, error }) {
    const [visible, setVisible] = useState(false);

    return (
        <label className="ui-field">
            {label}

            <span className="lock-password-input">
                <input
                    className="ui-input"
                    type={visible ? "text" : "password"}
                    value={value}
                    onChange={event => onChange(event.target.value)}
                    autoFocus={autoFocus}
                    autoComplete={autoComplete}
                    maxLength={72}
                    aria-invalid={Boolean(error)}
                    required
                />

                <button
                    type="button"
                    className="ui-icon-button"
                    onClick={() => setVisible(show => !show)}
                    aria-label={visible ? "Hide password" : "Show password"}
                >
                    {visible ? "🙈" : "👁"}
                </button>
            </span>

            {error && <span className="ui-field-error">{error}</span>}
        </label>
    );
}

// mode: "enable" | "unlock" | "change" | "disable"
// onSuccess(result) is called with the API data.
export default function NoteLockDialog({ open, mode, noteId, noteTitle, onClose, onSuccess }) {
    const [current, setCurrent] = useState("");
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (open) {
            setCurrent("");
            setPassword("");
            setConfirm("");
            setError("");
        }
    }, [open, mode]);

    const text = TEXT[mode] || TEXT.unlock;
    const needsCurrent = mode !== "enable";
    const needsNew = mode === "enable" || mode === "change";

    const mismatch = needsNew && confirm.length > 0 && password !== confirm;
    const tooShort = needsNew && password.length > 0 && password.length < MIN_LENGTH;

    async function submit(event) {
        event.preventDefault();

        if (busy) return;

        if (needsNew && (password.length < MIN_LENGTH || password !== confirm)) {
            setError(password !== confirm ? "Passwords do not match." : `Use at least ${MIN_LENGTH} characters.`);
            return;
        }

        setBusy(true);
        setError("");

        try {
            let response;

            if (mode === "enable") response = await noteSecurityApi.enable(noteId, password, confirm);
            if (mode === "unlock") response = await noteSecurityApi.unlock(noteId, current);
            if (mode === "change") response = await noteSecurityApi.change(noteId, current, password, confirm);
            if (mode === "disable") response = await noteSecurityApi.disable(noteId, current);

            const data = response.data.data;

            if (data.unlock_token) setUnlockToken(noteId, data.unlock_token);
            if (mode === "disable") clearUnlockToken(noteId);

            onSuccess?.(data, response.data.message);
            onClose?.();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal open={open} title={text.title} onClose={onClose} closeDisabled={busy} size="sm">
            <form onSubmit={submit} noValidate>
                <p className="ui-muted lock-help">
                    <span aria-hidden="true">🔒 </span>
                    {noteTitle ? <><strong>{noteTitle}</strong> · </> : null}
                    {text.help}
                </p>

                {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

                {needsCurrent && (
                    <PasswordField
                        label="Current note password"
                        value={current}
                        onChange={setCurrent}
                        autoFocus
                        autoComplete="current-password"
                    />
                )}

                {needsNew && (
                    <>
                        <PasswordField
                            label="New note password"
                            value={password}
                            onChange={setPassword}
                            autoFocus={!needsCurrent}
                            autoComplete="new-password"
                            error={tooShort ? `At least ${MIN_LENGTH} characters.` : ""}
                        />

                        <PasswordField
                            label="Confirm new password"
                            value={confirm}
                            onChange={setConfirm}
                            autoComplete="new-password"
                            error={mismatch ? "Passwords do not match." : ""}
                        />
                    </>
                )}

                <div className="lock-actions">
                    <button type="button" className="ui-button ui-button-ghost" onClick={onClose} disabled={busy}>
                        Cancel
                    </button>

                    <button
                        type="submit"
                        className={`ui-button ${mode === "disable" ? "ui-button-danger" : "ui-button-primary"}`}
                        disabled={busy || (needsCurrent && !current) || (needsNew && (!password || !confirm))}
                    >
                        {busy ? "Please wait..." : text.submit}
                    </button>
                </div>
            </form>
        </Modal>
    );
}
