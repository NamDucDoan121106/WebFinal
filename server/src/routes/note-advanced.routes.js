// ==========================================
// MEMBER C - ROUTES
// Mounted in app.js:
//   /api/notes          -> lock + share routes
//   /api/shared-with-me -> sharedRouter
//   /api/ai             -> aiRouter
// ==========================================

import { Router } from "express";

import { requireAuth } from "../middleware/auth.middleware.js";

import {
    notePasswordLimiter,
    aiLimiter
} from "../middleware/rate-limit.middleware.js";

import {
    enableLock,
    unlockNote,
    changeLock,
    disableLock
} from "../controllers/note-lock.controller.js";

import {
    getShares,
    createShares,
    updateShare,
    revokeShare,
    getSharedWithMe,
    getUnseenCount,
    markSharesSeen
} from "../controllers/share.controller.js";

import {
    summarizeNote,
    askNotes
} from "../controllers/ai.controller.js";

// ---------- /api/notes/:id/... ----------

export const noteAdvancedRouter = Router();

// requireAuth per route (not router.use) so other /api/notes
// routers (Member B) are not authenticated twice.

noteAdvancedRouter.post("/:id/lock", requireAuth, enableLock);
noteAdvancedRouter.post("/:id/unlock", requireAuth, notePasswordLimiter, unlockNote);
noteAdvancedRouter.post("/:id/change-lock", requireAuth, notePasswordLimiter, changeLock);
noteAdvancedRouter.post("/:id/disable-lock", requireAuth, notePasswordLimiter, disableLock);

noteAdvancedRouter.get("/:id/shares", requireAuth, getShares);
noteAdvancedRouter.post("/:id/shares", requireAuth, createShares);
noteAdvancedRouter.put("/:id/shares/:shareId", requireAuth, updateShare);
noteAdvancedRouter.delete("/:id/shares/:shareId", requireAuth, revokeShare);

// ---------- /api/shared-with-me ----------

export const sharedRouter = Router();

sharedRouter.use(requireAuth);

sharedRouter.get("/", getSharedWithMe);
sharedRouter.get("/unseen-count", getUnseenCount);
sharedRouter.post("/seen", markSharesSeen);

// ---------- /api/ai ----------

export const aiRouter = Router();

aiRouter.use(requireAuth);

aiRouter.post("/summary/:noteId", aiLimiter, summarizeNote);
aiRouter.post("/ask", aiLimiter, askNotes);
