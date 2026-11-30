// ==========================================
// MEMBER C - UNLOCKED NOTES (in memory only)
// ==========================================
//
// After the user enters a note password, the server returns a
// short-lived unlock token. We keep it in memory (never in
// localStorage) and attach it automatically to every request
// about that note, so Member B's code needs no extra work.

import http from "../api/http.js";

export const UNLOCK_HEADER = "X-Note-Unlock";

const tokens = new Map();
const listeners = new Set();

function notify() {
    for (const listener of listeners) listener();
}

export function setUnlockToken(noteId, token) {
    tokens.set(Number(noteId), token);
    notify();
}

export function getUnlockToken(noteId) {
    return tokens.get(Number(noteId)) || null;
}

export function clearUnlockToken(noteId) {
    tokens.delete(Number(noteId));
    notify();
}

export function clearAllUnlockTokens() {
    tokens.clear();
    notify();
}

export function isUnlocked(noteId) {
    return tokens.has(Number(noteId));
}

export function subscribeUnlocks(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

// Matches /notes/12, /notes/12/labels, /ai/summary/12 ...
const NOTE_URL = /^\/?(?:notes|ai\/summary)\/(\d+)(?:\/|$|\?)/;

http.interceptors.request.use(config => {
    const match = NOTE_URL.exec(config.url || "");

    if (match) {
        const token = getUnlockToken(match[1]);

        if (token) {
            config.headers = config.headers || {};
            config.headers[UNLOCK_HEADER] = token;
        }
    }

    return config;
});

// A 423 means the token expired or the password changed.
http.interceptors.response.use(
    response => response,
    error => {
        const match = NOTE_URL.exec(error.config?.url || "");

        if (error.response?.status === 423 && match) {
            clearUnlockToken(match[1]);
        }

        return Promise.reject(error);
    }
);
