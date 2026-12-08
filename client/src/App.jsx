import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import { AuthProvider } from "./auth/AuthContext.jsx";

import AuthPage from "./auth/AuthPages.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import VerifyPage from "./auth/VerifyPage.jsx";
import ForgotPassword from "./auth/ForgotPassword.jsx";

import ProfilePage from "./account/ProfilePage.jsx";
import ChangePasswordPage from "./account/ChangePasswordPage.jsx";
import PreferencesPage from "./account/PreferencesPage.jsx";
import PreferencesProvider from "./account/PreferencesProvider.jsx";

import NotesWorkspace from "./notes/NotesWorkspace.jsx";
import LabelsPage from "./labels/LabelsPage.jsx";

// Member C: layout, sharing, AI
import AppLayout from "./layout/AppLayout.jsx";
import SharedWithMePage from "./sharing/SharedWithMePage.jsx";
import AskAIPage from "./ai/AskAIPage.jsx";
import "./security/unlockStore.js";

import "./App.css";
import "./auth/auth.css";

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
                <Route path="/" element={<NotesWorkspace />} />

                {/* Member B: open NoteEditor for this id
                    (used by "Shared with me" and Ask AI references). */}
                <Route path="/notes/:id" element={<NotesWorkspace />} />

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
