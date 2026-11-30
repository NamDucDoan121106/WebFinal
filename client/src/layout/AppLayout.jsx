// ==========================================
// MEMBER C - APPLICATION LAYOUT (header + sidebar)
// ==========================================
//
// Desktop: fixed sidebar. Tablet/phone: sidebar becomes a
// slide-in drawer opened by the menu button.

import { useEffect, useState } from "react";
import { NavLink, Link, Outlet, useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "../auth/AuthContext.jsx";
import UnverifiedBanner from "../auth/UnverifiedBanner.jsx";
import Avatar from "../account/Avatar.jsx";
import NoteSearchBar from "../search/NoteSearchBar.jsx";
import { labelApi } from "../api/label.api.js";

import { ToastProvider } from "../ui/Toast.jsx";
import { useToast } from "../ui/toastContext.js";
import { errorMessage } from "../ui/errorMessage.js";
import { NoteSecurityProvider } from "../security/NoteSecurityProvider.jsx";
import { clearAllUnlockTokens } from "../security/unlockStore.js";
import { SharedNotificationsProvider } from "../sharing/SharedNotificationsProvider.jsx";
import { useSharedNotifications } from "../sharing/sharedNotificationsContext.js";
import { disconnectSocket } from "../realtime/socket.js";
import { NoteFiltersProvider } from "./NoteFiltersContext.jsx";
import { useNoteFilters } from "./noteFiltersContext.js";
import FridayOrb from "../ui/FridayOrb.jsx";

import "../ui/ui.css";
import "./layout.css";
import "../ui/orbit-skin.css";

function SidebarLabels({ onPick }) {
    const location = useLocation();
    const navigate = useNavigate();
    const { labelIds, setLabelIds } = useNoteFilters();
    const [labels, setLabels] = useState(null);

    // Reload when the route changes (labels may be edited on /labels).
    useEffect(() => {
        let active = true;

        labelApi.getAll()
            .then(response => {
                if (active) setLabels(response.data.data || []);
            })
            .catch(() => {});

        return () => {
            active = false;
        };
    }, [location.pathname]);

    // Drop selections for labels that were deleted.
    useEffect(() => {
        if (!labels) return;

        const existing = new Set(labels.map(label => label.id));

        setLabelIds(ids => ids.some(id => !existing.has(id))
            ? ids.filter(id => existing.has(id))
            : ids);
    }, [labels, setLabelIds]);

    function pick(id) {
        setLabelIds(id === null ? [] : [id]);
        navigate("/");
        onPick?.();
    }

    return (
        <div className="app-nav-group">
            <span className="app-nav-label" id="labels-heading">LABELS</span>

            <ul aria-labelledby="labels-heading">
                {(labels || []).map(label => (
                    <li key={label.id}>
                        <button
                            type="button"
                            className={`app-nav-link ${location.pathname === "/" && labelIds.includes(label.id) ? "active" : ""}`}
                            onClick={() => pick(label.id)}
                            aria-pressed={labelIds.includes(label.id)}
                        >
                            <span aria-hidden="true">🏷️</span>
                            <span className="app-nav-text">{label.name}</span>
                        </button>
                    </li>
                ))}

                <li>
                    <NavLink to="/labels" className="app-nav-link" onClick={onPick}>
                        <span aria-hidden="true">✏️</span>
                        <span className="app-nav-text">Manage labels</span>
                    </NavLink>
                </li>
            </ul>
        </div>
    );
}

function Shell() {
    const { user, logout } = useAuth();
    const toast = useToast();
    const location = useLocation();
    const navigate = useNavigate();
    const { unseen } = useSharedNotifications();
    const { keyword, setKeyword, labelIds, setLabelIds } = useNoteFilters();

    const [menuOpen, setMenuOpen] = useState(false);
    const [signingOut, setSigningOut] = useState(false);

    // Close the drawer after navigation and with Escape.
    useEffect(() => setMenuOpen(false), [location.pathname]);

    useEffect(() => {
        if (!menuOpen) return undefined;

        const onKey = event => event.key === "Escape" && setMenuOpen(false);

        document.addEventListener("keydown", onKey);

        return () => document.removeEventListener("keydown", onKey);
    }, [menuOpen]);

    function onSearch(value) {
        setKeyword(value);

        if (location.pathname !== "/") navigate("/");
    }

    async function signOut() {
        if (signingOut) return;

        setSigningOut(true);

        try {
            await logout();
            clearAllUnlockTokens();
            disconnectSocket();
        } catch (err) {
            toast.error(errorMessage(err, "Unable to sign out. Please try again."));
            setSigningOut(false);
        }
    }

    const close = () => setMenuOpen(false);
    const notesActive = location.pathname === "/" && labelIds.length === 0;

    return (
        <div className={`app-shell ${menuOpen ? "menu-open" : ""}`}>
            <a href="#main-content" className="app-skip-link">Skip to content</a>

            <aside id="app-sidebar" className="app-sidebar" aria-label="Main navigation">
                <div className="app-sidebar-top">
                    <Link to="/" className="app-brand" onClick={close} aria-label="Note App home">
                        <span className="app-planet" aria-hidden="true" />
                        <span className="app-brand-text">
                            <strong>Note App</strong>
                            <small>ORBIT · NOTES</small>
                        </span>
                    </Link>

                    <button type="button" className="ui-icon-button app-close-menu" onClick={close} aria-label="Close menu">
                        ✕
                    </button>
                </div>

                <nav className="app-nav">
                    <div className="app-nav-group">
                        <ul>
                            <li>
                                <NavLink
                                    to="/"
                                    end
                                    className={() => `app-nav-link ${notesActive ? "active" : ""}`}
                                    onClick={() => setLabelIds([])}
                                >
                                    <span aria-hidden="true">🗒️</span>
                                    <span className="app-nav-text">My notes</span>
                                </NavLink>
                            </li>

                            <li>
                                <NavLink to="/shared" className="app-nav-link">
                                    <span aria-hidden="true">👥</span>
                                    <span className="app-nav-text">Shared with me</span>
                                    {unseen > 0 && <span className="app-badge" aria-label={`${unseen} new`}>{unseen}</span>}
                                </NavLink>
                            </li>

                            <li>
                                <NavLink to="/ask" className="app-nav-link">
                                    <FridayOrb size={20} />
                                    <span className="app-nav-text">Ask Friday</span>
                                </NavLink>
                            </li>
                        </ul>
                    </div>

                    <SidebarLabels onPick={close} />

                    <div className="app-nav-group">
                        <span className="app-nav-label" id="account-heading">ACCOUNT</span>

                        <ul aria-labelledby="account-heading">
                            <li>
                                <NavLink to="/profile" className="app-nav-link">
                                    <span aria-hidden="true">👤</span>
                                    <span className="app-nav-text">Profile</span>
                                </NavLink>
                            </li>

                            <li>
                                <NavLink to="/change-password" className="app-nav-link">
                                    <span aria-hidden="true">🔑</span>
                                    <span className="app-nav-text">Change password</span>
                                </NavLink>
                            </li>

                            <li>
                                <NavLink to="/preferences" className="app-nav-link">
                                    <span aria-hidden="true">⚙️</span>
                                    <span className="app-nav-text">Preferences</span>
                                </NavLink>
                            </li>
                        </ul>
                    </div>
                </nav>

                <button type="button" className="ui-button ui-button-ghost app-signout" onClick={signOut} disabled={signingOut}>
                    {signingOut ? "Signing out..." : "Sign out"}
                </button>
            </aside>

            <div className="app-overlay" onClick={close} aria-hidden="true" />

            <div className="app-main-column">
                <header className="app-header">
                    <button
                        type="button"
                        className="ui-icon-button app-menu-button"
                        onClick={() => setMenuOpen(true)}
                        aria-label="Open menu"
                        aria-controls="app-sidebar"
                        aria-expanded={menuOpen}
                    >
                        ☰
                    </button>

                    <div className="app-search">
                        <NoteSearchBar value={keyword} onChange={onSearch} />
                    </div>

                    <Link to="/profile" className="app-header-avatar" aria-label="Open profile">
                        <Avatar src={user?.avatar_url} name={user?.display_name} size={40} />
                    </Link>
                </header>

                <main id="main-content" className="app-main" tabIndex={-1}>
                    <UnverifiedBanner />

                    {unseen > 0 && location.pathname !== "/shared" && (
                        <div className="app-share-notice" role="status">
                            <span>👥 {unseen} {unseen === 1 ? "note was" : "notes were"} shared with you.</span>
                            <Link to="/shared" className="ui-button ui-button-primary">View</Link>
                        </div>
                    )}

                    <Outlet />
                </main>
            </div>
        </div>
    );
}

export default function AppLayout() {
    return (
        <ToastProvider>
            <NoteFiltersProvider>
                <NoteSecurityProvider>
                    <SharedNotificationsProvider>
                        <Shell />
                    </SharedNotificationsProvider>
                </NoteSecurityProvider>
            </NoteFiltersProvider>
        </ToastProvider>
    );
}
