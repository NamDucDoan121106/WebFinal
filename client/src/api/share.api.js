import http from "./http.js";

// MEMBER C - Note sharing
export const shareApi = {
    list(noteId) {
        return http.get(`/notes/${noteId}/shares`);
    },

    create(noteId, emails, permission) {
        return http.post(`/notes/${noteId}/shares`, { emails, permission });
    },

    update(noteId, shareId, permission) {
        return http.put(`/notes/${noteId}/shares/${shareId}`, { permission });
    },

    revoke(noteId, shareId) {
        return http.delete(`/notes/${noteId}/shares/${shareId}`);
    },

    sharedWithMe() {
        return http.get("/shared-with-me");
    },

    unseenCount() {
        return http.get("/shared-with-me/unseen-count");
    },

    markSeen() {
        return http.post("/shared-with-me/seen");
    }
};
