import { BrowserRouter, Routes, Route, Navigate, Link } from "react-router-dom";

import { AuthProvider, useAuth } from "./auth/AuthContext.jsx";

import AuthPage from "./auth/AuthPages.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import VerifyPage from "./auth/VerifyPage.jsx";
import ForgotPassword from "./auth/ForgotPassword.jsx";

import ProfilePage from "./account/ProfilePage.jsx";
import ChangePasswordPage from "./account/ChangePasswordPage.jsx";
import PreferencesPage from "./account/PreferencesPage.jsx";
import PreferencesProvider from "./account/PreferencesProvider.jsx";

import LabelsPage from "./labels/LabelsPage.jsx";

// Member C: layout, sharing, AI
import AppLayout from "./layout/AppLayout.jsx";
import SharedWithMePage from "./sharing/SharedWithMePage.jsx";
import AskAIPage from "./ai/AskAIPage.jsx";
import "./security/unlockStore.js";

import "./App.css";
import "./auth/auth.css";

// ==========================================
// DASHBOARD
// ==========================================

// Temporary home (Member A). Member B replaces this
// with the notes grid/list page; layout comes from AppLayout.
function Dashboard() {
  const { user, notice } = useAuth();

  return (
    <div className="workspace-main">
        <header className="page-heading">
          <h1>Welcome, {user?.display_name || "User"}!</h1>

          <p className="ui-muted">Manage your account and personal workspace.</p>
        </header>

        {notice && (
          <div className="auth-success" role="status">
            {notice}
          </div>
        )}

        {/* ==================================
            ACCOUNT INFORMATION
            ================================== */}

        <section className="workspace-account">
          <h2>Account overview</h2>

          <div className="workspace-user-grid">
            <div>
              <span>Display name</span>
              <strong>{user?.display_name}</strong>
            </div>

            <div>
              <span>Email address</span>
              <strong>{user?.email}</strong>
            </div>

            <div>
              <span>User ID</span>
              <strong>{user?.id}</strong>
            </div>

            <div>
              <span>Account status</span>

              <strong
                className={
                  user?.is_verified
                    ? "workspace-verified"
                    : "workspace-unverified"
                }
              >
                {user?.is_verified ? "Verified" : "Not verified"}
              </strong>
            </div>
          </div>
        </section>

        {/* ==================================
            QUICK ACTIONS
            ================================== */}

        <h2 className="workspace-section-title">Quick actions</h2>

        <section className="workspace-actions">
          {/* PROFILE */}

          <Link to="/profile" className="workspace-action-card">
            <span className="workspace-action-icon">{"\u{1F464}"}</span>

            <h3>My Profile</h3>

            <p>Update your display name and profile picture.</p>

            <span className="workspace-action-text">
              Manage profile {"\u2192"}
            </span>
          </Link>

          {/* CHANGE PASSWORD */}

          <Link to="/change-password" className="workspace-action-card">
            <span className="workspace-action-icon">{"\u{1F512}"}</span>

            <h3>Account Security</h3>

            <p>Change your password and secure your account.</p>

            <span className="workspace-action-text">
              Change password {"\u2192"}
            </span>
          </Link>

          {/* PREFERENCES */}

          <Link to="/preferences" className="workspace-action-card">
            <span className="workspace-action-icon">{"\u2699\uFE0F"}</span>

            <h3>Preferences</h3>

            <p>Customize your personal application settings.</p>

            <span className="workspace-action-text">
              Open settings {"\u2192"}
            </span>
          </Link>

          {/* LABEL MANAGEMENT */}

          <Link to="/labels" className="workspace-action-card">
            <span className="workspace-action-icon">{"\u{1F3F7}\uFE0F"}</span>

            <h3>Manage Labels</h3>

            <p>Create, rename and organize your custom labels.</p>

            <span className="workspace-action-text">
              Manage labels {"\u2192"}
            </span>
          </Link>

          {/* NOTE MANAGEMENT */}

          <div className="workspace-action-card coming-soon">
            <span className="workspace-action-icon">{"\u{1F4DD}"}</span>

            <h3>My Notes</h3>

            <p>Create, organize and manage your notes.</p>

            <span className="workspace-coming-soon">Coming soon</span>
          </div>
        </section>
    </div>
  );
}

// ==========================================
// APPLICATION ROUTING
// ==========================================

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <PreferencesProvider>
          <Routes>
            {/* PUBLIC ROUTES */}

            <Route
              path="/login"
              element={<AuthPage key="login" mode="login" />}
            />

            <Route
              path="/register"
              element={<AuthPage key="register" mode="register" />}
            />

            <Route path="/verify/:token" element={<VerifyPage />} />

            <Route path="/forgot-password" element={<ForgotPassword />} />

            {/* PROTECTED ROUTES */}

            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/" element={<Dashboard />} />

                {/* Member B: open NoteEditor for this id
                    (used by "Shared with me" and Ask AI references). */}
                <Route path="/notes/:id" element={<Dashboard />} />

                <Route path="/shared" element={<SharedWithMePage />} />

                <Route path="/ask" element={<AskAIPage />} />

                <Route path="/profile" element={<ProfilePage />} />

                <Route path="/change-password" element={<ChangePasswordPage />} />

                <Route path="/preferences" element={<PreferencesPage />} />

                <Route path="/labels" element={<LabelsPage />} />
              </Route>
            </Route>

            {/* FALLBACK ROUTE */}

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </PreferencesProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
