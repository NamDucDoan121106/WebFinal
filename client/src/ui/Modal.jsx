import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import "./ui.css";

// Accessible dialog: Esc closes, focus moves inside and is
// restored afterwards, Tab stays inside the dialog.
export default function Modal({
    open,
    title,
    onClose,
    children,
    footer,
    size = "md",
    closeDisabled = false
}) {
    const titleId = useId();
    const panelRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;

        const previous = document.activeElement;
        const panel = panelRef.current;

        const focusable = () => [...panel.querySelectorAll(
            "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"
        )].filter(element => !element.disabled);

        // Prefer the first form field, then any focusable element.
        const firstField = panel.querySelector("input:not([disabled]), textarea:not([disabled]), select:not([disabled])");

        (firstField || focusable()[0] || panel).focus();

        function onKeyDown(event) {
            if (event.key === "Escape" && !closeDisabled) {
                event.stopPropagation();
                onClose?.();
            }

            if (event.key === "Tab") {
                const items = focusable();

                if (items.length === 0) return;

                const first = items[0];
                const last = items[items.length - 1];

                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        }

        document.addEventListener("keydown", onKeyDown);
        document.body.classList.add("ui-no-scroll");

        return () => {
            document.removeEventListener("keydown", onKeyDown);
            document.body.classList.remove("ui-no-scroll");
            previous?.focus?.();
        };
    }, [open, onClose, closeDisabled]);

    if (!open) return null;

    return createPortal(
        <div
            className="ui-modal-backdrop"
            onMouseDown={event => {
                if (event.target === event.currentTarget && !closeDisabled) onClose?.();
            }}
        >
            <div
                ref={panelRef}
                className={`ui-modal ui-modal-${size}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
            >
                <header className="ui-modal-header">
                    <h2 id={titleId}>{title}</h2>

                    <button
                        type="button"
                        className="ui-icon-button"
                        onClick={onClose}
                        disabled={closeDisabled}
                        aria-label="Close dialog"
                    >
                        ✕
                    </button>
                </header>

                <div className="ui-modal-body">{children}</div>

                {footer && <footer className="ui-modal-footer">{footer}</footer>}
            </div>
        </div>,
        document.body
    );
}
