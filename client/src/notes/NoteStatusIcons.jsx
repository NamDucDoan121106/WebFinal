// ==========================================
// MEMBER C - SPECIAL NOTE ICONS (for Member B cards)
// ==========================================
//
// <NoteStatusIcons note={note} />   // uses is_pinned, is_locked, is_shared
// Works in both grid and list view.

import "./note-status.css";

export function NoteStatusIcons({ note }) {
    const icons = [
        note?.is_pinned && { key: "pinned", icon: "📌", label: "Pinned" },
        note?.is_locked && { key: "locked", icon: "🔒", label: "Password-protected" },
        note?.is_shared && { key: "shared", icon: "👥", label: "Shared" }
    ].filter(Boolean);

    if (icons.length === 0) return null;

    return (
        <span className="note-status-icons">
            {icons.map(item => (
                <span key={item.key} className={`note-status note-status-${item.key}`} title={item.label} role="img" aria-label={item.label}>
                    {item.icon}
                </span>
            ))}
        </span>
    );
}

export default NoteStatusIcons;
