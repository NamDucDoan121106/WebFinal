import Avatar from "../account/Avatar.jsx";

import "./realtime.css";

// Shows who is currently viewing / editing the note.
export default function PresenceBar({ users = [], connected = true, currentUserId }) {
    const others = users.filter(user => user.id !== currentUserId);

    return (
        <div className="presence-bar" aria-live="polite">
            <span className={`presence-dot ${connected ? "online" : "offline"}`} aria-hidden="true" />

            <span className="ui-muted presence-text">
                {!connected
                    ? "Reconnecting..."
                    : others.length === 0
                        ? "Only you are here"
                        : `${others.map(user => user.display_name).join(", ")} ${others.length === 1 ? "is" : "are"} here`}
            </span>

            <span className="presence-avatars">
                {others.slice(0, 4).map(user => (
                    <span key={user.id} title={`${user.display_name} (${user.role === "read" ? "viewing" : "editing"})`}>
                        <Avatar src={user.avatar_url} name={user.display_name} size={28} />
                    </span>
                ))}
            </span>
        </div>
    );
}
