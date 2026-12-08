import NotesWorkspace from "../notes/NotesWorkspace.jsx";
import { ToastProvider } from "../ui/Toast.jsx";
import { NoteFiltersProvider } from "../layout/NoteFiltersContext.jsx";
import { NoteSecurityProvider } from "../security/NoteSecurityProvider.jsx";
import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";

export default function ProtectedRoute() {
    const { status, refresh } = useAuth();

    if (status === "loading") {
        return (
            <div className="auth-status" role="status">
                Checking your session...
            </div>
        );
    }

    if (status === "offline") {
        return <main className="workspace-main" style={{maxWidth:1100,margin:"24px auto",padding:20}}>
            <h1>Note App — Offline workspace</h1>
            <p role="status">Local copy only. Reconnect to verify your account.</p>
            <ToastProvider><NoteFiltersProvider><NoteSecurityProvider><NotesWorkspace offlineOnly /></NoteSecurityProvider></NoteFiltersProvider></ToastProvider>
        </main>;
    }

    if (status === "error") {
        return (
            <div className="auth-status">
                <p>Unable to connect to the server.</p>

                <button onClick={refresh}>
                    Try again
                </button>
            </div>
        );
    }

    if (status === "guest") {
        return <Navigate to="/login" replace />;
    }

    // The verification banner is shown by AppLayout (Member C),
    // so it appears once on every protected page.
    return <Outlet />;
}
