<p align="center">
  <img src="frontend/public/codenadi-logo.jpg" alt="CodeNadi Logo" width="640" />
</p>

# CodeNadi

**Turn any React / Next.js + Supabase (or JS/HTML) project into understanding.**

CodeNadi statically analyzes a public GitHub repository—without ever executing its code—and shows:
1. **What the project does** — traced end-to-end from UI button/form to function, API route, and database table, plus a plain-English **Summary & Pitch**.
2. **Whether each feature actually works** — verified against your live site using **Playwright** browser tests.
3. **Whether the builder understands their own project** — tested through an interactive **Viva Quiz** generated from the project's real code graph.
4. **Change Guard & Project Proof Cards** — immutable commit snapshots to catch regressions across pushes, plus shareable `/proof/<id>` pages gated by live-site ownership verification.

---

## Core Principles

- **Deterministic facts first**: Feature tracing, live browser tests, and multiple-choice Viva quizzes work **with zero LLM API key**. Optional Gemini integration only enhances free-text grading and explanations.
- **Honest evidence labels**: Every result is labelled **`Verified (tested)`**, **`Found in code`**, or **`Guess`**, with exact `file:line` references for code findings.
- **Zero cloned code execution**: Repositories are shallow-cloned with git hooks disabled (`core.hooksPath=/dev/null`), parsed statically with **Tree-sitter**, and deleted immediately after each scan.
- **Safety by design**: Delete and payment actions are skipped automatically as **`not tested by design`**. Private/local network URLs are blocked by default. Secrets detected by Gitleaks are masked and stripped before any optional LLM call.

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 18, Vite, TypeScript | Interactive SaaS dashboard, Feature Map, Live Test Studio, Viva Arena, and Change Guard diff UI |
| **Backend API** | Python, FastAPI, Uvicorn | Scan orchestration, auth/workspace isolation, REST endpoints, and webhook handling |
| **Static Analysis** | `tree-sitter`, NetworkX | AST parsing of JSX/TSX/JS/HTML handlers, cross-file resolution, and feature call graphs |
| **Live Verification** | Playwright | Headless browser execution checking network requests, HTTP status, DOM changes, and console errors |
| **Database** | SQLite (dev) / PostgreSQL (prod) | Persists scans, graph nodes/edges, snapshots, test runs, Viva sessions, and Proof Cards |
| **Security Extras** | Gitleaks + SQL RLS analyzer | Secret scanning (masked previews) and Supabase Row-Level Security migration checks |

---

## Key Features

- **Feature Trace Explorer**: Traces UI handlers (`onClick`, `onSubmit`, `addEventListener`, HTML `#id` bindings) to functions, API routes, auth actions, and Supabase tables (`from('table').insert/select/update/delete`). Unresolvable paths are labelled **`Guess`**.
- **Summary & Pitch**: Reads `README.md`, `package.json`, HTML metadata, and parsed modules to generate a plain-English project briefing, core module breakdown, structured hackathon pitch, and Judge Q&A prep.
- **Live Pulse Tests (Playwright)**: Executes non-destructive flows on your deployed URL, retries failed flows twice to filter out flakiness, and captures screenshots.
- **Viva Mode**: Generates up to 10 curated MCQ and optional free-text questions from your project's code graph, with per-feature understanding scores (`correct / asked`).
- **Change Guard**: Stores immutable scan snapshots with Git commit SHAs and stable feature IDs; diffs snapshots to flag `regressed`, `fixed`, `new`, `removed`, or `unchanged` features and attributes likely changed files (or reports `cause unknown` when no file intersects). Includes a debounced, rate-limited GitHub push webhook (`/api/webhooks/github`).
- **Project Proof Card**: Generates a frozen public page at `/proof/<id>` (only after `/.well-known/codenadi-verify.txt` ownership verification passes) showing tested features, commit SHA, `tested on <date>`, and `self-taken, unsupervised` Viva score—with zero code, secrets, or security findings exposed.
- **Per-Browser Workspace Isolation**: Even in local/guest mode, each browser receives a signed `HttpOnly` workspace cookie so projects are never mixed across devices.

---

## Project Structure

```text
CodeNadi/
├── backend/
│   ├── api/         # FastAPI app, SQLite/PostgreSQL DB layer, config, auth, job queue
│   ├── explain/     # Deterministic RubricEngine, sanitizer, project brief generator, Gemini adapter
│   ├── extras/      # Gitleaks scanner, SQL RLS audit, rescan diff, Change Guard, Proof Card
│   ├── graph/       # NetworkX feature graph builder & cross-file resolver
│   ├── ingest/      # Non-executing git cloner, URL/SSRF validator, stack detector, live verifier
│   ├── parser/      # Tree-sitter JS/TS/TSX + HTML parser
│   ├── tester/      # Playwright flow planner & retry-capable runner
│   └── viva/        # Graph-backed Viva question generator & scorer
├── frontend/        # React + Vite + TypeScript dashboard
├── sample_app/      # Sample React + Supabase app with planted broken button, key, and missing RLS
├── tests/           # Unit, integration, Part A/B, workspace isolation, and 10-app benchmark tests
├── Dockerfile.backend
├── Dockerfile.frontend
├── docker-compose.yml
└── .env.example
```

---

## Local Setup

### 1. Environment Configuration
Copy `.env.example` to `.env` (optional for local SQLite dev):
```bash
cp .env.example .env
```

### 2. Backend (FastAPI)
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
playwright install chromium
uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload
```
- API Docs: `http://127.0.0.1:8000/docs`
- Privacy Policy: `http://127.0.0.1:8000/privacy`

### 3. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173/` in your browser.

### 4. Docker Compose (Production-style with PostgreSQL)
```bash
docker compose up --build
```

---

## Running Tests

### Backend (`pytest`)
```bash
.venv/bin/pytest -v
```
Includes unit tests for Phases 1–7, the 10-app benchmark suite, Project Brief extraction, Change Guard regression/retry tests, Project Proof Card lifecycle tests, and per-browser workspace isolation tests.

### Frontend (`tsc`, `vite build`, `vitest`)
```bash
cd frontend
npm run build
npm test
```
