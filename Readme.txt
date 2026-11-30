Web Programming & Applications - 503073
Final Project - Semester I/2026-2027
Project: Note Management Application (Orbit Notes)

Online: https://webfinal-wdvg.onrender.com
Repository: https://github.com/NamDucDoan121106/WebFinal
Demo account: TO BE PROVIDED BY THE TEAM IN THE SUBMISSION (do not use personal accounts).

Stack: React 18, Vite, Express, Node.js 22 (see Dockerfile; confirm course requirement),
Prisma 7, MySQL 8 locally, TiDB Cloud with TLS in production, Cloudinary,
Gmail SMTP locally / Gmail API on Render, Gemini API, Socket.IO, PWA / IndexedDB.

LOCAL SETUP (PowerShell)
1. Copy .env.example to .env and server/.env.example to server/.env if missing.
   Set real credentials privately. Do not overwrite a working .env.
   Match MYSQL_* values to the existing MySQL volume. For Vite port 5174,
   set server/.env APP_URL=http://localhost:5174. Remove duplicate keys.
2. Use Docker Desktop. For an existing database on port 3307, reuse it.
   Otherwise: docker compose up -d db
3. cd server; npm ci; npx prisma generate; npx prisma migrate status
   For a new empty local database: npx prisma migrate deploy
   Never reset an existing or production database.
4. npm run check:services; npm test; node scripts/test-db.js
5. npm run dev (backend port 3000).
6. In another terminal: cd client; npm ci; npm run lint; npm run build
   npm run dev -- --port 5174 --strictPort
7. Open http://localhost:5174.

DOCKER (full application)
Set APP_URL to the browser origin of the bundled app. The primary compose
file sets http://localhost:3000. From the repository root: docker compose up -d --build
Open http://localhost:3000. Never use down -v on a database you want to retain.

RENDER
Use the branch containing the reviewed final commit and the root Dockerfile.
Set NODE_ENV=production, APP_URL to the online HTTPS origin, DB_TARGET=cloud,
DB_SSL=true, remote DATABASE_URL, JWT_SECRET, MAIL_PROVIDER=gmail-api,
MAIL_FROM, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN,
Cloudinary URL or three Cloudinary fields, GEMINI_API_KEY and optional model names.
Health check: /healthz. Verify the database schema before deploying migrations.
Render Free may take longer on the first request after inactivity.

ACCEPTANCE
Run local and online tests for all 32 rubric items. Test upload, preview,
download, removal, authorization, sharing, realtime, AI and offline sync.
Do not include .env, node_modules, dist or private keys in the submission.
Add the required demo account and video/rubric before submitting.
