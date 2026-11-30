// ==========================================
// MEMBER C - SOCKET.IO CLIENT (one connection per tab)
// ==========================================
//
// Same origin as the page, so the httpOnly session cookie
// is sent automatically during the handshake.

import { io } from "socket.io-client";

let socket = null;

export function getSocket() {
    if (!socket) {
        socket = io({
            path: "/socket.io",
            withCredentials: true,
            transports: ["websocket", "polling"]
        });
    }

    return socket;
}

// Call on logout so the next user gets a fresh authenticated socket.
export function disconnectSocket() {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
}
