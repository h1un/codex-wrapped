# CODEX WRAPPED 2026

Local-first recap for Codex session exports. JSONL files are parsed in the browser; only the optional letter request sends limited prompt samples to the server, and sharing stores an allowlisted statistics summary without conversation text.

## Run locally

1. Install Node.js 22 or later.
2. Run `npm install` and `npm run dev`.
3. Open `http://localhost:3000`. Use **이 Mac의 Codex 기록 불러오기** to read the local desktop history database (`~/.codex/thread_history_1.sqlite`) read-only. It runs only on localhost and sends only optional short samples if you request an AI letter. Alternatively, select the Codex `sessions` directory to import JSONL files. Chromium browsers support directory selection; elsewhere select the `.jsonl` files inside it.

## Optional server features

Copy `.env.example` to `.env.local` and configure only the features you intend to enable:

- `OPENAI_API_KEY`: enables the optional Korean recap letter. The server sends summary statistics and at most 12 user-message excerpts (240 characters each); the API key never reaches the browser.
- `SUPABASE_URL` and `SUPABASE_SECRET_KEY`: enable public share links. Run `supabase/schema.sql` in the Supabase SQL editor. Keep the secret key server-side. The legacy `SUPABASE_SERVICE_ROLE_KEY` name is also accepted.

Without these settings, local analysis and PNG export still work; the corresponding server feature returns a setup message.

## Current MVP boundary

The local desktop database import is available only while running locally; a deployed site cannot access the computer's private Codex database. Browser folder import, shared parser/analytics, PNG export, optional AI letter endpoint, Supabase summary storage, and public share page are implemented. CLI pairing is not implemented because this checkout has no published CLI package or installed production configuration; the interface does not claim that `npx codex-wrapped` works.

The work-type and developer-type labels are keyword-based heuristics, not an AI assessment. Session timestamps are only counted when present in the JSONL event envelope.
