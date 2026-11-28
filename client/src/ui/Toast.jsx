import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

import "./ui.css";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);
    const nextId = useRef(1);

    const dismiss = useCallback(id => {
        setToasts(list => list.filter(toast => toast.id !== id));
    }, []);

    const show = useCallback((message, type = "info", duration = 4000) => {
        const id = nextId.current++;

        setToasts(list => [...list.slice(-3), { id, message, type }]);

        if (duration > 0) setTimeout(() => dismiss(id), duration);

        return id;
    }, [dismiss]);

    const api = useMemo(() => ({
        show,
        success: message => show(message, "success"),
        error: message => show(message, "error", 6000),
        info: message => show(message, "info"),
        dismiss
    }), [show, dismiss]);

    return (
        <ToastContext.Provider value={api}>
            {children}

            <div className="ui-toast-region" aria-live="polite" aria-atomic="false">
                {toasts.map(toast => (
                    <div key={toast.id} className={`ui-toast ui-toast-${toast.type}`} role={toast.type === "error" ? "alert" : "status"}>
                        <span>{toast.message}</span>

                        <button type="button" className="ui-icon-button" onClick={() => dismiss(toast.id)} aria-label="Dismiss notification">
                            ✕
                        </button>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

export function useToast() {
    const context = useContext(ToastContext);

    if (!context) throw new Error("useToast must be used inside ToastProvider.");

    return context;
}
