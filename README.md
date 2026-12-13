<p align="center">
  <img src="frontend/public/codenadi-logo.jpg" alt="CodeNadi" width="680" />
</p>

<p align="center">
  <strong>Trace what your app actually does, test it live in a browser, and prep for your own viva.</strong>
</p>

<p align="center">
  <a href="https://codenadi.vercel.app">
    <img src="https://img.shields.io/badge/Live%20App-codenadi.vercel.app-00e676?style=flat-square&logo=vercel&logoColor=black" alt="Live on Vercel" />
  </a>
  <a href="https://github.com/adityaswaroop1100-jpg/CodeNadi/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/adityaswaroop1100-jpg/CodeNadi/ci.yml?branch=main&style=flat-square&label=CI" alt="CI" />
  </a>
  <img src="https://img.shields.io/badge/React-18-00d4ff?style=flat-square&logo=react&logoColor=white" alt="React 18" />
  <img src="https://img.shields.io/badge/FastAPI-Python-00e676?style=flat-square&logo=fastapi&logoColor=black" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Tree--sitter-AST-a855f7?style=flat-square" alt="Tree-sitter" />
  <img src="https://img.shields.io/badge/Playwright-Live%20Tests-2ead33?style=flat-square&logo=playwright&logoColor=white" alt="Playwright" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-94a3b8?style=flat-square" alt="MIT License" />
  </a>
</p>

---

### Why I built this

A lot of students and beginners build full React / Next.js + Supabase apps with AI coding tools, ship them, and then get stuck in a hackathon demo or college viva when someone asks: *"Where does this button write?"* or *"Does that flow actually work?"*

**CodeNadi** takes a public GitHub repo, parses the source statically (it never executes your repo's code), maps every button and form down to its handlers and Supabase tables, optionally clicks through the live deployed site with Playwright, and generates a viva quiz from the real code graph.

No LLM key is required. Static tracing, live tests, and multiple-choice viva quizzes all run deterministically out of the box.

---

<p align="center">
  <img src="docs/screenshots/home.png" alt="CodeNadi Dashboard" width="960" />
</p>

---

### How it works

```mermaid
flowchart LR
    A[Public GitHub URL] --> B[Shallow Clone<br/>hooks disabled]
    B --> C[Tree-sitter AST<br/>JSX / TSX / JS / HTML]
    C --> D[NetworkX Call Graph<br/>UI → Function → API / Table]
    D --> E[Feature Map &<br/>Summary / Pitch]
    D --> F[Playwright Live Tests<br/>with 2x retry]
    D --> G[Viva Quiz<br/>Graph-backed MCQs]
    D --> H[Change Guard &<br/>Public Proof Card]
```

Every result carries an explicit source label so nothing is faked:
- `Verified (tested)` for flows confirmed in a live Playwright run
- `Found in code` with `file:line` references from Tree-sitter parsing
- `Guess` whenever a handler or dynamic target cannot be resolved statically
- `not tested by design` for destructive actions like delete or payment flows

---

### What's inside

- **Feature Map** — traces `onClick`, `onSubmit`, `addEventListener`, and `#id` bindings across imports to functions, API routes, auth calls, and Supabase `from('table')` queries.
- **Summary & Pitch** — reads `README.md`, `package.json`, HTML metadata, and parsed modules to put together a readable project overview, stack breakdown, and demo pitch.
- **Live Browser Pulse** — runs non-destructive flows against your deployed URL in Playwright, verifies the network request, response status, DOM update, and console cleanliness, and retries failed flows twice to filter out flakiness.
- **Viva Mode** — builds multiple-choice questions straight from your project's call graph (with distractors pulled from your own tables/routes) and tracks per-feature scores (`correct / asked`). Optional Gemini support grades free-text answers if `GEMINI_API_KEY` is set.
- **Change Guard** — saves immutable snapshots per commit SHA with stable feature IDs, diffs two scans (`regressed`, `fixed`, `new`, `removed`, `unchanged`), and intersects git-changed files with the feature's graph path to pinpoint likely causes (or says `cause unknown`). Includes a debounced GitHub push webhook at `/api/webhooks/github`.
- **Project Proof Card** — publishes a frozen `/proof/<id>` page after live-site ownership verification (`/.well-known/codenadi-verify.txt`) passes. Shows tested features, commit SHA, `tested on <date>`, and the `self-taken, unsupervised` viva score without exposing source code, secrets, or security findings.
- **Security Extras** — runs Gitleaks (always masked) and checks SQL migrations for tables missing Row Level Security.
- **Workspace Isolation** — signed `HttpOnly` workspace cookies keep scans separate per browser in local/guest mode, and cloned repos plus test credentials are wiped right after each scan.

---

### Repo layout

```text
CodeNadi/
├── backend/
│   ├── api/         # FastAPI routes, SQLite/Postgres DB layer, auth, job queue
│   ├── explain/     # Deterministic rubric engine, sanitizer, project brief, optional Gemini adapter
│   ├── extras/      # Gitleaks, SQL RLS check, Change Guard diffing, Proof Cards
│   ├── graph/       # NetworkX feature graph & cross-file import resolver
│   ├── ingest/      # Non-executing git cloner, SSRF/URL guard, stack detector, live-site verifier
│   ├── parser/      # Tree-sitter JS/TS/TSX + HTML parsers
│   ├── tester/      # Playwright flow planner & retry runner
│   └── viva/        # Graph-based question generator & scorer
├── frontend/        # React 18 + Vite + TypeScript dashboard
├── sample_app/      # Demo React + Supabase app with planted issues for testing
├── tests/           # Unit, integration, Change Guard, Proof Card, and 10-app benchmark tests
└── docker-compose.yml
```

---

### Local setup

**1. Backend**

```bash
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
playwright install chromium
uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload
```

FastAPI docs are at `http://127.0.0.1:8000/docs`.

**2. Frontend**

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

**3. Docker (with PostgreSQL)**

```bash
docker compose up --build
```

**4. Cloud deployment (Vercel + Render / Railway)**

- **Frontend:** deployed on Vercel at [codenadi.vercel.app](https://codenadi.vercel.app) using `frontend/vercel.json`.
- **Backend:** deploy `Dockerfile.backend` (FastAPI + Tree-sitter + Playwright Chromium + Gitleaks + PostgreSQL) via `render.yaml` on Render or directly on Railway, then add a `/api/:path*` rewrite in `frontend/vercel.json` pointing to your backend URL.

---

### Running tests

```bash
# Backend (unit, integration, benchmark, Change Guard, Proof Card)
.venv/bin/pytest -v

# Frontend (typecheck, production build, vitest)
cd frontend && npm run build && npm test
```

---

### License

[MIT](LICENSE)
