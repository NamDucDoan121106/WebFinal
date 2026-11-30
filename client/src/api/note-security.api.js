import http from "./http.js";

// MEMBER C - Password-protected notes
export const noteSecurityApi = {
    enable(noteId, password, confirmPassword) {
        return http.post(`/notes/${noteId}/lock`, {
            password,
            confirm_password: confirmPassword
        });
    },

    unlock(noteId, currentPassword) {
        return http.post(`/notes/${noteId}/unlock`, {
            current_password: currentPassword
        });
    },

    change(noteId, currentPassword, password, confirmPassword) {
        return http.post(`/notes/${noteId}/change-lock`, {
            current_password: currentPassword,
            password,
            confirm_password: confirmPassword
        });
    },

    disable(noteId, currentPassword) {
        return http.post(`/notes/${noteId}/disable-lock`, {
            current_password: currentPassword
        });
    }
};
