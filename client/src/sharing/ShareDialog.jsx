// ==========================================
// MEMBER C - SHARE A NOTE
// ==========================================
//
// <ShareDialog open noteId={id} noteTitle={title}
//     onClose={...} onSharesChange={count => ...} />

import { useCallback, useEffect, useState } from "react";

import Modal from "../ui/Modal.jsx";
import ConfirmDialog from "../ui/ConfirmDialog.jsx";
import Avatar from "../account/Avatar.jsx";
import { Skeleton } from "../ui/Feedback.jsx";
import { errorMessage } from "../ui/errorMessage.js";
import { useToast } from "../ui/toastContext.js";
import { shareApi } from "../api/share.api.js";

import "./sharing.css";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatDate(value) {
    return new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

export default function ShareDialog({ open, noteId, noteTitle, onClose, onSharesChange }) {
    const toast = useToast();

    const [shares, setShares] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState("");

    const [emails, setEmails] = useState([]);
    const [draft, setDraft] = useState("");
    const [permission, setPermission] = useState("read");
    const [formError, setFormError] = useState("");
    const [busy, setBusy] = useState(false);

    const [revoking, setRevoking] = useState(null);

    const applyShares = useCallback(list => {
        setShares(list);
        onSharesChange?.(list.length);
    }, [onSharesChange]);

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError("");

        try {
            const response = await shareApi.list(noteId);
            setShares(response.data.data);
        } catch (err) {
            setLoadError(errorMessage(err, "Unable to load recipients."));
        } finally {
            setLoading(false);
        }
    }, [noteId]);

    useEffect(() => {
        if (open && noteId) {
            setEmails([]);
            setDraft("");
            setPermission("read");
            setFormError("");
            load();
        }
    }, [open, noteId, load]);

    // Turn typed text into email chips (Enter, comma, space, paste).
    function commitDraft(text = draft) {
        const parts = text.split(/[\s,;]+/).map(part => part.trim().toLowerCase()).filter(Boolean);

        if (parts.length === 0) return emails;

        const invalid = parts.filter(part => !EMAIL.test(part));

        if (invalid.length > 0) {
            setFormError(`Invalid email: ${invalid.join(", ")}`);
            return null;
        }

        const next = [...new Set([...emails, ...parts])];

        setEmails(next);
        setDraft("");
        setFormError("");

        return next;
    }

    function onDraftKeyDown(event) {
        if (["Enter", ",", " "].includes(event.key) && draft.trim()) {
            event.preventDefault();
            commitDraft();
        }

        if (event.key === "Backspace" && !draft && emails.length > 0) {
            setEmails(list => list.slice(0, -1));
        }
    }

    async function submit(event) {
        event.preventDefault();

        if (busy) return;

        const list = commitDraft();

        if (!list) return;

        if (list.length === 0) {
            setFormError("Enter at least one email address.");
            return;
        }

        setBusy(true);
        setFormError("");

        try {
            const response = await shareApi.create(noteId, list, permission);

            applyShares(response.data.data);
            setEmails([]);
            toast.success(response.data.message);
        } catch (err) {
            setFormError(errorMessage(err, "Unable to share the note."));
        } finally {
            setBusy(false);
        }
    }

    async function changePermission(share, value) {
        try {
            const response = await shareApi.update(noteId, share.id, value);

            applyShares(response.data.data);
            toast.success(`${share.recipient.email} can now ${value === "edit" ? "edit" : "only read"} this note.`);
        } catch (err) {
            toast.error(errorMessage(err, "Unable to update permission."));
        }
    }

    async function confirmRevoke() {
        const share = revoking;

        try {
            const response = await shareApi.revoke(noteId, share.id);

            applyShares(response.data.data);
            toast.success(`Access removed for ${share.recipient.email}.`);
        } catch (err) {
            toast.error(errorMessage(err, "Unable to revoke access."));
        } finally {
            setRevoking(null);
        }
    }

    return (
        <>
            <Modal open={open} title={`Share "${noteTitle || "note"}"`} onClose={onClose} size="md">
                <form onSubmit={submit} noValidate>
                    <label className="ui-field" htmlFor="share-email-input">
                        Recipients (registered users)
                    </label>

                    <div className="share-chips" onClick={() => document.getElementById("share-email-input")?.focus()}>
                        {emails.map(email => (
                            <span key={email} className="share-chip">
                                {email}

                                <button
                                    type="button"
                                    onClick={() => setEmails(list => list.filter(item => item !== email))}
                                    aria-label={`Remove ${email}`}
                                >
                                    ✕
                                </button>
                            </span>
                        ))}

                        <input
                            id="share-email-input"
                            type="email"
                            inputMode="email"
                            value={draft}
                            onChange={event => setDraft(event.target.value)}
                            onKeyDown={onDraftKeyDown}
                            onBlur={() => draft.trim() && commitDraft()}
                            onPaste={event => {
                                event.preventDefault();
                                commitDraft(draft + " " + event.clipboardData.getData("text"));
                            }}
                            placeholder={emails.length ? "" : "name@example.com, another@example.com"}
                            aria-describedby="share-email-help"
                            autoComplete="off"
                        />
                    </div>

                    <p id="share-email-help" className="ui-muted share-help">
                        Press Enter or comma after each email.
                    </p>

                    <div className="share-form-row">
                        <label className="ui-field share-permission">
                            Permission
                            <select className="ui-input" value={permission} onChange={event => setPermission(event.target.value)}>
                                <option value="read">Read-only</option>
                                <option value="edit">Can edit</option>
                            </select>
                        </label>

                        <button type="submit" className="ui-button ui-button-primary" disabled={busy || (!emails.length && !draft.trim())}>
                            {busy ? "Sharing..." : "Share"}
                        </button>
                    </div>

                    {formError && <div className="ui-alert ui-alert-error" role="alert">{formError}</div>}
                </form>

                <h3 className="share-section-title">People with access</h3>

                {loading && <Skeleton lines={2} />}

                {loadError && (
                    <div className="ui-alert ui-alert-error" role="alert">
                        {loadError}{" "}
                        <button type="button" className="ui-button ui-button-ghost" onClick={load}>Retry</button>
                    </div>
                )}

                {!loading && !loadError && shares.length === 0 && (
                    <p className="ui-muted">This note is not shared with anyone yet.</p>
                )}

                <ul className="share-list">
                    {shares.map(share => (
                        <li key={share.id} className="share-row">
                            <Avatar src={share.recipient.avatar_url} name={share.recipient.display_name} size={40} />

                            <div className="share-person">
                                <strong>{share.recipient.display_name}</strong>
                                <span className="ui-muted">{share.recipient.email}</span>
                                <span className="ui-muted share-date">Shared {formatDate(share.shared_at)}</span>
                            </div>

                            <select
                                className="ui-input share-row-select"
                                value={share.permission}
                                onChange={event => changePermission(share, event.target.value)}
                                aria-label={`Permission for ${share.recipient.email}`}
                            >
                                <option value="read">Read-only</option>
                                <option value="edit">Can edit</option>
                            </select>

                            <button
                                type="button"
                                className="ui-icon-button"
                                onClick={() => setRevoking(share)}
                                aria-label={`Revoke access for ${share.recipient.email}`}
                                title="Revoke access"
                            >
                                🗑
                            </button>
                        </li>
                    ))}
                </ul>
            </Modal>

            <ConfirmDialog
                open={Boolean(revoking)}
                title="Revoke access?"
                message={revoking ? `${revoking.recipient.email} will no longer see this note.` : ""}
                confirmLabel="Revoke"
                danger
                onConfirm={confirmRevoke}
                onCancel={() => setRevoking(null)}
            />
        </>
    );
}
