// ==========================================
// MEMBER C - "NEW SHARED NOTE" NOTIFICATIONS
// ==========================================
//
// - On login: unseen count from the server -> banner in the layout.
// - While online: Socket.IO pushes share:received -> toast.

import { useCallback, useEffect, useState } from "react";

import { shareApi } from "../api/share.api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useToast } from "../ui/toastContext.js";
import { getSocket } from "../realtime/socket.js";

import { SharedContext } from "./sharedNotificationsContext.js";

export function SharedNotificationsProvider({ children }) {
    const { user } = useAuth();
    const toast = useToast();
    const [unseen, setUnseen] = useState(0);

    const refresh = useCallback(async () => {
        try {
            const response = await shareApi.unseenCount();
            setUnseen(response.data.data.unseen);
        } catch {
            // Non-critical: the banner simply does not show.
        }
    }, []);

    const clearUnseen = useCallback(async () => {
        setUnseen(0);

        try {
            await shareApi.markSeen();
        } catch {
            refresh();
        }
    }, [refresh]);

    useEffect(() => {
        if (!user) return undefined;

        refresh();

        const socket = getSocket();

        function onReceived(payload) {
            setUnseen(count => count + 1);
            toast.info(`${payload.from} shared a note with you.`);
        }

        function onRevoked() {
            refresh();
        }

        socket.on("share:received", onReceived);
        socket.on("share:revoked", onRevoked);

        return () => {
            socket.off("share:received", onReceived);
            socket.off("share:revoked", onRevoked);
        };
    }, [user, refresh, toast]);

    return (
        <SharedContext.Provider value={{ unseen, clearUnseen, refresh }}>
            {children}
        </SharedContext.Provider>
    );
}
