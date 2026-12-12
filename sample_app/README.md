# CodeNadi Sample App

A small React + Vite + Supabase (`@supabase/supabase-js`) app used to verify CodeNadi's tracing, Playwright live testing, and supporting security checks.

## Planted Behaviors
- **Working**: `Add Note` (inserts into `notes`), `Refresh Notes` (selects from `notes`)
- **Skipped by design**: `Delete Note` (calls `.delete()` on `notes`)
- **Broken button**: `Sync Backup` (logs a console error, makes no request, changes no UI)
- **Fake key**: `PLANTED_FAKE_GITHUB_TOKEN` in `src/config.ts`
- **Missing RLS**: `audit_logs` table in `supabase/migrations/001_init.sql`

## Setup (Option A: Local Postgres + PostgREST)
1. Start PostgreSQL and load `supabase/migrations/001_init.sql`.
2. Run `postgrest` with `PGRST_DB_URI`, `PGRST_DB_SCHEMA=public`, `PGRST_DB_ANON_ROLE=web_anon` on port `3001`.
3. Copy `.env.example` to `.env`, run `npm install && npm run dev`.

## Setup (Option B: Docker Compose / Supabase CLI)
1. Run `docker compose up -d` in `sample_app/`.
2. Copy `.env.example` to `.env`, run `npm install && npm run dev`.
