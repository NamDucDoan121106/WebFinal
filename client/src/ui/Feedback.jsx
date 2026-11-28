import "./ui.css";

export function Spinner({ label = "Loading..." }) {
    return (
        <span className="ui-spinner-wrap" role="status">
            <span className="ui-spinner" aria-hidden="true" />
            <span className="ui-sr-only">{label}</span>
        </span>
    );
}

export function Skeleton({ lines = 3, card = false }) {
    return (
        <div className={card ? "ui-skeleton-card" : undefined} aria-hidden="true">
            {Array.from({ length: lines }, (_, index) => (
                <div key={index} className="ui-skeleton-line" style={{ width: `${90 - index * 15}%` }} />
            ))}
        </div>
    );
}

export function EmptyState({ icon = "🗒️", title, message, action }) {
    return (
        <div className="ui-empty">
            <div className="ui-empty-icon" aria-hidden="true">{icon}</div>
            <h3>{title}</h3>
            {message && <p className="ui-muted">{message}</p>}
            {action}
        </div>
    );
}

export function ErrorState({ message, onRetry }) {
    return (
        <div className="ui-error-state" role="alert">
            <p>{message || "Something went wrong."}</p>
            {onRetry && (
                <button type="button" className="ui-button ui-button-ghost" onClick={onRetry}>
                    Try again
                </button>
            )}
        </div>
    );
}

export function errorMessage(error, fallback = "Something went wrong. Please try again.") {
    if (error?.code === "ERR_NETWORK") return "Cannot reach the server. Check your connection.";

    return error?.response?.data?.message || fallback;
}
