import http from "./http.js";

// MEMBER C - AI features
export const aiApi = {
    summarize(noteId) {
        return http.post(`/ai/summary/${noteId}`);
    },

    ask(question) {
        return http.post("/ai/ask", { question });
    }
};
