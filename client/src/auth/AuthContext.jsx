import {
    createContext,
    useContext,
    useEffect,
    useState,
    useCallback,
    useRef
} from "react";

import { authApi } from "../api/auth.api.js";
import { rememberOfflineIdentity, readOfflineIdentity, forgetOfflineIdentity, OFFLINE_GATE } from "./offline-session.js";

import { clearAllUnlockTokens } from "../security/unlockStore.js";
import { disconnectSocket } from "../realtime/socket.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {

    const [session, setSession] = useState({
        user: null,
        status: "loading",
        notice: ""
    });

    const requestVersion = useRef(0);
    const signingOut = useRef(false);
    const statusRef = useRef(session.status);
    statusRef.current = session.status;

    // ==========================================
    // INVALIDATE OLD REQUESTS
    // ==========================================

    const invalidateRequests = useCallback(() => {
        requestVersion.current++;
    }, []);

    // ==========================================
    // REFRESH CURRENT SESSION
    // ==========================================

    const refresh = useCallback(async () => {

        if (signingOut.current) return;
        const version = ++requestVersion.current;

        try {

            const response = await authApi.me();

            if (version !== requestVersion.current) {
                return;
            }

            rememberOfflineIdentity(response.data.data);
            setSession(previous => ({
                ...previous,
                user: response.data.data,
                status: "authenticated"
            }));

        } catch (error) {

            if (version !== requestVersion.current) {
                return;
            }

            if ([401, 403].includes(error.response?.status)) {
                forgetOfflineIdentity();
                clearAllUnlockTokens(); disconnectSocket();
                setSession({ user: null, status: "guest", notice: "" });
            } else if (!error.response) {
                // A cold start may recover a local workspace, but never an authenticated route.
                const cached = readOfflineIdentity();
                setSession(previous => {
                    if (previous.status === "authenticated" && previous.user) return previous;
                    if (cached && (!navigator.onLine || previous.status === "offline")) {
                        return { user: cached, status: "offline", notice: "" };
                    }
                    return { user: null, status: "error", notice: "" };
                });
            } else {
                setSession({ user: null, status: "error", notice: "" });
            }
        }

    }, []);

    // ==========================================
    // INITIAL SESSION AND WINDOW FOCUS
    // ==========================================

    useEffect(() => {

        refresh();

        // The offline workspace controls reconnection so an open draft is not unmounted.
        const handleFocus = () => { if (statusRef.current !== "offline") void refresh(); };
        const handleStorage = event => {
            if (statusRef.current === "offline" && (event.key === OFFLINE_GATE || event.key === null) && !readOfflineIdentity()) {
                invalidateRequests();
                setSession(previous => previous.status === "offline"
                    ? { user: null, status: "error", notice: "" } : previous);
            }
        };
        window.addEventListener("storage", handleStorage);

        window.addEventListener(
            "focus",
            handleFocus
        );

        return () => {

            invalidateRequests();
            window.removeEventListener("storage", handleStorage);

            window.removeEventListener(
                "focus",
                handleFocus
            );

        };

    }, [refresh, invalidateRequests]);

    // ==========================================
    // APPLY AUTHENTICATION RESPONSE
    // ==========================================

    function applyAuthResponse(response) {

        invalidateRequests();
        rememberOfflineIdentity(response.data.data);

        setSession({
            user: response.data.data,
            status: "authenticated",
            notice: response.data.message || ""
        });

        return response.data;
    }

    // ==========================================
    // LOGIN
    // ==========================================

    async function login(data) {

        const response = await authApi.login(data);

        return applyAuthResponse(response);
    }

    // ==========================================
    // REGISTER
    // ==========================================

    async function register(data) {

        const response = await authApi.register(data);

        return applyAuthResponse(response);
    }

    // ==========================================
    // LOGOUT
    // ==========================================

    async function logout() {

        signingOut.current = true;
        invalidateRequests();
        forgetOfflineIdentity();
        clearAllUnlockTokens(); disconnectSocket();
        try {
            await authApi.logout();
            setSession({ user: null, status: "guest", notice: "" });
        } finally {
            signingOut.current = false;
        }
    }

    // ==========================================
    // AUTH CONTEXT PROVIDER
    // ==========================================

    return (
        <AuthContext.Provider
            value={{
                ...session,
                login,
                register,
                logout,
                refresh
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

// ==========================================
// CUSTOM AUTH HOOK
// ==========================================

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {

    const context = useContext(AuthContext);

    if (!context) {
        throw new Error(
            "useAuth must be used inside AuthProvider."
        );
    }

    return context;
}