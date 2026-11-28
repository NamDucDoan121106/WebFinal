# Phần C – Ghi chú nâng cao, AI, Giao diện chung (mục 23–30)

Tài liệu cho cả nhóm, đặc biệt là **B**: phần C đã làm gì và B cần nối vào `NoteEditor` / danh sách ghi chú như thế nào.

---

## 1. Đã làm xong

| # | Tính năng | Backend | Frontend |
|---|---|---|---|
| 23 | Bật/tắt khóa ghi chú | `POST /api/notes/:id/lock`, `/disable-lock` | `NoteLockControls`, `NoteLockDialog` |
| 24 | Mở khóa, đổi mật khẩu ghi chú | `/unlock`, `/change-lock` + `assertNoteUnlocked()` cho mọi API ghi chú | `NoteSecurityProvider` → `ensureUnlocked(note)` |
| 25 | Chia sẻ và nhận | `/api/notes/:id/shares` (GET/POST/PUT/DELETE), `/api/shared-with-me` | `ShareDialog`, trang `/shared`, banner + toast + badge khi có ghi chú mới được chia sẻ |
| 26 | Sửa chung realtime | Socket.IO (`server/src/realtime/socket.js`) | `useNoteRealtime()`, `PresenceBar` |
| 27 | AI tóm tắt | `POST /api/ai/summary/:noteId` | `AISummaryPanel` (có nút tạo lại) |
| 28 | AI hỏi đáp | `POST /api/ai/ask` (embedding + cosine + LLM) | Trang `/ask`, trích dẫn [1][2] bấm được |
| 29–30 | UI/UX, responsive | – | `AppLayout` (header, sidebar, drawer trên mobile), `Modal`, `ConfirmDialog`, `Toast`, `Skeleton`, `EmptyState`, `ErrorState` |
| 18 | Icon trạng thái (B dùng) | `noteStatusFlags()` | `NoteStatusIcons` |

Đã kiểm thử với MySQL thật: 37 kiểm thử API và socket (khóa, chia sẻ, phân quyền, realtime) đều PASS. Giao diện đã chạy thử trên Chrome ở desktop, tablet và mobile, cả dark mode.

---

## 2. Quy tắc bảo mật dùng chung

**Quyền truy cập ghi chú** (`server/src/services/note-access.service.js`):

```js
const { note, role } = await getNoteAccess(req.auth.userId, noteId);
// role: "owner" | "edit" | "read" ; không có quyền → 404
```

**Ghi chú bị khóa:** sau khi nhập đúng mật khẩu, server trả về `unlock_token` (hết hạn sau 30 phút; tự mất hiệu lực khi đổi hoặc tắt mật khẩu). Frontend tự gắn token vào header `X-Note-Unlock` cho mọi request `/notes/:id...` và `/ai/summary/:id` (xem `security/unlockStore.js`). **B không cần tự gửi header.**

---

## 3. Việc B cần làm (backend)

Trong `GET / PUT / DELETE /api/notes/:id` của B:

```js
import {
    getNoteAccess, assertNoteUnlocked, requireOwner, requireEditor, noteStatusFlags
} from "../services/note-access.service.js";
import { broadcastNoteUpdate } from "../realtime/socket.js";

// GET /api/notes/:id  (owner + người được chia sẻ)
const { note, role } = await getNoteAccess(req.auth.userId, noteId);
assertNoteUnlocked(req, note);            // 423 nếu chưa mở khóa
// trả về kèm: role, is_owner: role === "owner"

// PUT /api/notes/:id
const { note, role } = await getNoteAccess(req.auth.userId, noteId);
requireEditor(role);                      // người chỉ đọc → 403
assertNoteUnlocked(req, note);
const updated = await prisma.note.update(...);
broadcastNoteUpdate(noteId, updated, req.user);   // người khác thấy ngay

// DELETE /api/notes/:id
const { note, role } = await getNoteAccess(req.auth.userId, noteId);
requireOwner(role);                       // chỉ chủ ghi chú được xóa
assertNoteUnlocked(req, note);
```

`GET /api/notes` (danh sách): **không trả `content` của ghi chú bị khóa**. Thêm cờ trạng thái:

```js
const notes = await prisma.note.findMany({
    where: buildOwnedNotesWhere(userId, req.query),   // của A
    orderBy: notesOrderBy,
    include: { _count: { select: { shares: true, attachments: true } }, note_labels: { include: { label: true } } }
});

res.json({ success: true, data: notes.map(n => ({
    id: n.id, title: n.title, color: n.color,
    content: n.password_hash ? null : n.content,
    ...noteStatusFlags(n),               // is_pinned, is_locked, is_shared
    labels: n.note_labels.map(x => x.label),
    attachments_count: n._count.attachments,
    created_at: n.created_at, updated_at: n.updated_at
}))});
```

Không bao giờ trả `password_hash` ra frontend.

---

## 4. Việc B cần làm (frontend)

Layout đã bọc mọi trang đã đăng nhập (`App.jsx` → `<AppLayout>`). Trang `/` hiện vẫn là Dashboard tạm của A: **B thay bằng trang ghi chú**, và route `/notes/:id` phải mở `NoteEditor` của ghi chú đó (trang "Shared with me" và Ask AI đang link tới đây).

### 4.1 Danh sách ghi chú

```jsx
import { useNoteFilters } from "../layout/NoteFiltersContext.jsx";
import useNoteSearch from "../hooks/useNoteSearch.js";            // của A
import { NoteStatusIcons } from "../notes/NoteStatusIcons.jsx";
import { useNoteSecurity } from "../security/NoteSecurityProvider.jsx";
import ConfirmDialog from "../ui/ConfirmDialog.jsx";
import { Skeleton, EmptyState, ErrorState } from "../ui/Feedback.jsx";
import { useToast } from "../ui/Toast.jsx";

const { keyword, labelIds } = useNoteFilters();   // ô tìm kiếm ở header + nhãn ở sidebar
const { notes, loading, error, refresh } = useNoteSearch({ keyword, labelIds });
const { ensureUnlocked } = useNoteSecurity();

// Trong mỗi thẻ ghi chú (grid và list):
<NoteStatusIcons note={note} />

// Mở / xóa ghi chú bị khóa: hỏi mật khẩu trước
async function openNote(note) {
    if (!(await ensureUnlocked(note))) return;     // người dùng bấm Hủy
    navigate(`/notes/${note.id}`);
}
```

### 4.2 Trong `NoteEditor` (chỉ khi ghi chú đã có `id`)

```jsx
import NoteLockControls from "../security/NoteLockControls.jsx";
import ShareDialog from "../sharing/ShareDialog.jsx";
import AISummaryPanel from "../ai/AISummaryPanel.jsx";
import useNoteRealtime from "../realtime/useNoteRealtime.js";
import PresenceBar from "../realtime/PresenceBar.jsx";

const live = useNoteRealtime(note?.id, {
    enabled: Boolean(note?.id),
    onRemoteUpdate: ({ title, content }) => { setTitle(title); setContent(content); }
});

function onChangeContent(value) {
    setContent(value);
    // Ghi chú đang mở realtime: gửi qua socket (server tự lưu DB).
    // Nếu sendEdit trả về false thì dùng auto-save REST bình thường.
    if (!live.sendEdit(title, value)) scheduleAutoSave();
}

<PresenceBar users={live.users} connected={live.connected} currentUserId={user.id} />
<textarea readOnly={live.readOnly} ... />                 // người chỉ đọc không sửa được

{isOwner && (
  <>
    <NoteLockControls noteId={note.id} noteTitle={title} isLocked={note.is_locked}
        onChange={locked => setNote(n => ({ ...n, is_locked: locked }))} />
    <button onClick={() => setShareOpen(true)}>Share</button>
    <ShareDialog open={shareOpen} noteId={note.id} noteTitle={title}
        onClose={() => setShareOpen(false)}
        onSharesChange={count => setNote(n => ({ ...n, is_shared: count > 0 }))} />
  </>
)}

<AISummaryPanel noteId={note.id} />
```

---

## 5. Cấu hình

`server/.env`:

```dotenv
GEMINI_API_KEY=...            # lấy tại https://aistudio.google.com/apikey
GEMINI_MODEL=                 # để trống = gemini-flash-latest
GEMINI_EMBEDDING_MODEL=       # để trống = gemini-embedding-001
```

Trên Render cũng thêm `GEMINI_API_KEY`. Socket.IO chạy chung port với Express, nên không cần cấu hình gì thêm. Vite đã có sẵn proxy `/socket.io`.

---

## 6. Quyết định thiết kế (để trả lời khi vấn đáp)

- **Khóa ghi chú:** bcrypt; bật khóa thì nhập 2 lần; đổi mật khẩu cần mật khẩu cũ + mới 2 lần; tắt khóa phải nhập lại mật khẩu. Mỗi người (kể cả người được chia sẻ) đều phải nhập mật khẩu. Server kiểm tra qua `unlock_token` ký bằng JWT, gắn với dấu vân tay của hash nên đổi mật khẩu là token cũ mất hiệu lực. Giới hạn 10 lần nhập sai / 10 phút.
- **Chia sẻ:** chỉ chủ ghi chú quản lý; email phải là tài khoản đã đăng ký; không chia sẻ cho chính mình; gửi email báo (lỗi email không làm hỏng việc chia sẻ); thông báo khi đăng nhập dựa vào cột `seen`, kèm thông báo tức thì qua socket.
- **Realtime:** xác thực socket bằng cookie JWT + `token_version` giống `requireAuth`; mỗi lần sửa đều kiểm tra lại quyền (bị hạ xuống chỉ đọc hoặc bị thu hồi là bị chặn ngay); bản đến sau ghi đè bản trước.
- **AI Q&A:** embedding được tính lại khi ghi chú thay đổi (so `updated_at`); tìm theo ngữ nghĩa bằng cosine, không so khớp từ khóa; lấy 5 ghi chú gần nhất có điểm ≥ 0.35; không bao giờ đưa ghi chú bị khóa vào AI.
