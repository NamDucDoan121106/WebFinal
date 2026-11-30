// ==========================================
// MEMBER C - "SHARED WITH ME" SECTION
// ==========================================

import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import Avatar from "../account/Avatar.jsx";
import { Skeleton, EmptyState, ErrorState } from "../ui/Feedback.jsx";
import { errorMessage } from "../ui/errorMessage.js";
import { useNoteSecurity } from "../security/noteSecurityContext.js";
import { shareApi } from "../api/share.api.js";
import { useSharedNotifications } from "./sharedNotificationsContext.js";
import { getSocket } from "../realtime/socket.js";
import { NoteStatusIcons } from "../notes/NoteStatusIcons.jsx";

import "./sharing.css";

function formatDate(value) {
    return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function SharedWithMePage() {
    const navigate = useNavigate();
    const { ensureUnlocked } = useNoteSecurity();
    const { clearUnseen } = useSharedNotifications();

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        setError("");

        try {
            const response = await shareApi.sharedWithMe();
            setItems(response.data.data);

            if (response.data.meta.unseen > 0) clearUnseen();
        } catch (err) {
            setError(errorMessage(err, "Unable to load shared notes."));
        } finally {
            setLoading(false);
        }
    }, [clearUnseen]);

    useEffect(() => {
        load();

        // Refresh when someone shares, changes or revokes access.
        const socket = getSocket();
        const events = ["share:received", "share:updated", "share:revoked"];

        events.forEach(event => socket.on(event, load));

        return () => events.forEach(event => socket.off(event, load));
    }, [load]);

    async function open(item) {
        if (await ensureUnlocked(item.note)) navigate(`/notes/${item.note.id}`);
    }

    return (
        <section className="page-section" aria-labelledby="shared-title">
            <header className="page-heading">
                <h1 id="shared-title">Shared with me</h1>
                <p className="ui-muted">Notes other people have shared with you.</p>
            </header>

            {loading && (
                <div className="shared-grid">
                    {[1, 2, 3].map(key => <Skeleton key={key} card lines={4} />)}
                </div>
            )}

            {!loading && error && <ErrorState message={error} onRetry={load} />}

            {!loading && !error && items.length === 0 && (
                <EmptyState
                    icon="🤝"
                    title="Nothing shared yet"
                    message="When someone shares a note with you, it will appear here."
                />
            )}

            {!loading && !error && items.length > 0 && (
                <ul className="shared-grid">
                    {items.map(item => (
                        <li key={item.share_id}>
                            <button
                                type="button"
                                className={`shared-card ${item.seen ? "" : "shared-card-new"}`}
                                style={item.note.color ? { background: item.note.color } : undefined}
                                onClick={() => open(item)}
                                aria-label={`Open ${item.note.title}, shared by ${item.owner.display_name}, ${item.permission === "edit" ? "can edit" : "read-only"}`}
                            >
                                <div className="shared-card-top">
                                    <span className={`share-badge share-badge-${item.permission}`}>
                                        {item.permission === "edit" ? "✏️ Can edit" : "👁 Read-only"}
                                    </span>

                                    <NoteStatusIcons note={item.note} />
                                </div>

                                <h3>{item.note.title}</h3>

                                <p className="shared-card-content">
                                    {item.note.is_locked ? "🔒 Password-protected note" : item.note.content}
                                </p>

                                <footer className="shared-card-owner">
                                    <Avatar src={item.owner.avatar_url} name={item.owner.display_name} size={28} />

                                    <span>
                                        <strong>{item.owner.display_name}</strong>
                                        <small className="ui-muted">{item.owner.email} · {formatDate(item.shared_at)}</small>
                                    </span>

                                    {!item.seen && <span className="shared-new-dot">New</span>}
                                </footer>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
