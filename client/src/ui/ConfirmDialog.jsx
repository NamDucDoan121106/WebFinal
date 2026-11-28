import Modal from "./Modal.jsx";

export default function ConfirmDialog({
    open,
    title = "Are you sure?",
    message,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    danger = false,
    busy = false,
    onConfirm,
    onCancel
}) {
    return (
        <Modal
            open={open}
            title={title}
            onClose={onCancel}
            closeDisabled={busy}
            size="sm"
            footer={
                <>
                    <button type="button" className="ui-button ui-button-ghost" onClick={onCancel} disabled={busy}>
                        {cancelLabel}
                    </button>

                    <button
                        type="button"
                        className={`ui-button ${danger ? "ui-button-danger" : "ui-button-primary"}`}
                        onClick={onConfirm}
                        disabled={busy}
                    >
                        {busy ? "Please wait..." : confirmLabel}
                    </button>
                </>
            }
        >
            <p className="ui-muted">{message}</p>
        </Modal>
    );
}
