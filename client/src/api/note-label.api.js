import http from "./http.js";

// PUT /api/notes/:id/labels  { label_ids: [1, 2] }
// An empty array removes every label from the note.
export const noteLabelApi = {
  update(noteId, labelIds) {
    return http.put(`/notes/${noteId}/labels`, {
      label_ids: labelIds,
    });
  },
};
