# Loop

An AI interview coach built to train **articulation under pressure** — explaining what you already know to an interviewer in ~90 seconds, naming tradeoffs unprompted, with a persistent memory of where you are actually weak.

Two engines share one concept-level proficiency model:

- **Interviewer** — runs realistic, voice-first mock interviews (one question at a time, probing follow-ups, no hints or in-session feedback), with automatic fallback to text.
- **Evaluator** — reads the finished transcript once and produces a structured **Report** mapping both strengths and gaps to real Concept IDs. Those writes update proficiency in both directions, set future interview difficulty, and feed an explicit **Readiness Verdict** against a named external bar.
- **Tutor** _(deferred past Phase 1)_ — coaches delivery with immediate feedback, branching on proficiency (articulation drills when you know the concept, teaching when you do not).

---

## Core Design Principles

Loop's architecture and UI enforce a few domain rules that are semantic, not cosmetic:

- **Unknown is not 0 and not 50.** Unassessed concepts are explicitly tracked as unmeasured and excluded from readiness averages until measured (starting with a fixed-difficulty Baseline Interview).
- **The system owns difficulty.** You choose topic, length, and interview style; Loop derives difficulty from your proficiency in the concepts in scope. Running below system difficulty is allowed, but marked **Practice** and excluded from your Readiness Verdict.
- **Three session classes count differently.** Normal sessions update proficiency and count toward verdicts. **Practice** sessions and **partial** evaluations (abandoned sessions with at least 3 substantive answers) update proficiency, but are excluded from verdicts.
- **Bidirectional proficiency updates.** Strong interview performance raises proficiency; gaps lower it. Scores move proportionally toward bounds rather than in flat steps, and deltas from unapproved questions count at half weight.
- **Falsifiable readiness, not a flattering score.** Readiness is reported as an explicit `pass` / `not ready` call against a named external bar (e.g., _"Senior system design loop at a big tech company"_) with blocking reasons and sample-size calibration caveats, biased toward _not ready_.
- **Voice-first, dark-first, no-crutch room.** The interview room hides the live transcript by default (behind a toggle), shows no scores or correctness signals during the interview, and uses a subtle audio-reactive indicator solely to confirm system state.
- **Deliberately lean Phase 1 stack.** Postgres plus two model providers — no Redis, no external job runner, no auth provider. `userId` foreign keys exist on every table from the first migration so multi-tenancy is later a config change rather than a refactor.
- **A stated stopping condition.** After ten real interview sessions, if Loop hasn't taught something that wouldn't have been learned otherwise, work stops rather than adding features ([ADR 0012](docs/adr/0012-stopping-condition.md)).

---

## Current Status (Phase 1)

**Implemented:**

- **Curriculum graph** — 6 authored topics and 61 concepts with dependency validation (`src/lib/curriculum`) seeded into Postgres alongside authored seed questions.
- **Session setup & Baseline Interview** — Active topic selection, typed `SessionConfig`, fixed-difficulty baseline measurement, and system-owned difficulty with Practice mode.
- **Interview room (Voice + Text)** — Realtime voice via Gemini Live (`src/lib/voice`), microphone capture, audio playback, listening indicator, barge-in support, hidden-by-default transcript, and automatic fallback to text over the same interviewer persona.
- **Abandonment & resumption** — Voice connection drops are resumable within a 3-minute window; deliberate exits are final; inactive sessions (3 min voice / 30 min text) are swept and partially evaluated when they have at least 3 substantive answers.
- **Evaluator & Postgres job runner** — Single-pass post-interview evaluation with `z.enum`-constrained Concept IDs, retry with validation error injection, and a `ReportJob` table swept on session end and via cron (`/api/cron/report-jobs`).
- **Report UI** — Ordered takeaway → model answer → dimension scores → concept gaps (linked to next actions), with user disagreement feedback.
- **Proficiency model & Readiness Verdict engine** — Proportional scoring, assessed-state tracking, exposure tracking to prevent repeated questions, next-action dashboard (`/`), full proficiency map (`/proficiency`), interview history (`/history`), and verdict engine (`/api/verdicts`).
- **Question generation & CLI approval** — Offline question generation script (`pnpm db:seed:questions`) and interactive terminal approval queue (`pnpm approve`).

**Intentionally deferred past Phase 1:**

- **Tutor engine** (articulation drills and fallback teaching)
- **SM-2 spaced-repetition scheduler** (schema columns exist; scheduling logic ships later)
- **Multi-tenant authentication** (single-user stub in `src/lib/auth`)

---

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript 5
- **Styling:** Tailwind CSS v4 (dark-first Graphite / Cobalt palette)
- **Database:** PostgreSQL + Prisma 7 (`@prisma/adapter-pg`)
- **Validation:** Zod v4
- **Models:** `@google/genai` (interactive interviewer, voice via Gemini Live, question generation) and `@anthropic-ai/sdk` (Evaluator)
- **Testing:** Vitest 5 + Testing Library (`jsdom` and `node` environments)
- **Background sweeps:** Vercel Cron (`vercel.json`) hitting `/api/cron/report-jobs` every 5 minutes

---

## Architecture

### Model & Voice Seams

Every LLM call goes through `getModel(role)` in `src/lib/model`, and every realtime voice session goes through `createVoiceSession()` in `src/lib/voice`.

| Role             | Default Provider & Model      | Purpose                                                  |
| ---------------- | ----------------------------- | -------------------------------------------------------- |
| `interviewer`    | `gemini` / `gemini-3.8-flash` | Interactive text interviewer & voice fallback            |
| `tutor`          | `gemini` / `gemini-3.8-flash` | Tutor engine (deferred)                                  |
| `planner`        | `gemini` / `gemini-3.8-flash` | Planning & question generation                           |
| `grader`         | `gemini` / `gemini-3.8-flash` | Lightweight grading                                      |
| `evaluator`      | `anthropic` / `claude-opus-5` | Post-interview transcript evaluation & Report generation |
| Voice (realtime) | `gemini` / `gemini-3.8-live`  | Realtime speech-to-speech interview room                 |

- **Strict SDK boundary:** Vendor SDKs (`@google/genai`, `@anthropic-ai/sdk`, etc.) may only be imported inside `src/lib/model/providers/` and `src/lib/voice/providers/`. This is enforced by `no-restricted-imports` in `eslint.config.mjs`.
- **Prompt caching by layout:** Cache-stable content (system prompt, question context) always precedes volatile transcript turns so repeated turns hit provider prompt caches.
- **Swapping the evaluator:** Override via `EVALUATOR_MODEL="provider/model"` or edit `src/lib/model/routing.ts`. In non-production environments, if `ANTHROPIC_API_KEY` is unset, `evaluator` falls back to `gemini/gemini-3.8-flash`.

### Directory Layout

```text
src/
  app/
    page.tsx                       Next-action dashboard
    start-interview/               Session configuration & doorway
    interview/[id]/                Voice + text interview room
    interview/[id]/report/         Post-interview report view
    proficiency/                   Full concept proficiency map
    history/                       Past sessions & outcomes
    api/
      sessions/                    Session creation, turns, voice, resume, end, report
      user/topics/                 Active topic preferences
      verdicts/                    Topic readiness verdicts
      cron/report-jobs/            Abandonment + ReportJob sweep endpoint
      verify/                      End-to-end model + DB verification route
  components/ui/                   Shared Graphite/Cobalt UI primitives
  lib/
    model/                         LanguageModel seam, routing table, provider adapters, pricing
    voice/                         VoiceSession seam, persona prompt, Gemini Live adapter
    curriculum/                    Authored 6-topic graph, validation, path selection
    interview/                     Pure interview state machine, prompts, seed questions, service
    evaluator/                     Evaluator pass, dynamic z.enum schema, ReportJob runner
    proficiency/                   Proportional scoring, system-owned difficulty, readiness math
    questions/                     Question store, exposure filtering, generation & approval
    report/                        Report read/feedback service
    session/                       Typed SessionConfig, abandonment rules, sweep logic
    verdict/                       Named external bars, verdict & calibration engine
    dashboard/                     Dashboard aggregation service
    db/                            Prisma client singleton
    auth/                          Single-user stub (getCurrentUser)
prisma/
  schema.prisma                    Postgres schema (User, Session, Message, Topic, Concept, Question, Report, ReportJob, ...)
  seed.ts                          Validates and seeds topics, concepts, and authored questions
scripts/
  seed-questions.ts                Generates LLM questions per concept (unapproved by default)
  approve.ts                       Interactive CLI to approve/reject generated questions
  verify-persona.ts                Live check for interviewer persona robustness
  verify-voice.ts                  Live check for Gemini Live voice connection
docs/
  adr/0001–0013                    Architecture Decision Records (highest authority)
  loop-prd.md                      Product Requirements Document
```

---

## Authored Curriculum Topics

| Topic ID             | Title                   | Concepts |
| -------------------- | ----------------------- | -------- |
| `system-design`      | System Design           | 11       |
| `frontend-internals` | Frontend Internals      | 10       |
| `backend-rest-apis`  | Backend & REST APIs     | 10       |
| `nodejs`             | Node.js                 | 10       |
| `postgres`           | PostgreSQL              | 10       |
| `behavioral`         | Behavioral & Leadership | 10       |

---

## Getting Started

### Prerequisites

- **Node.js `22.22.2`** (pinned in `.nvmrc` — Prisma 7 rejects Node 23.x)
- **pnpm** (`packageManager` is `pnpm@11.8.0`)
- **PostgreSQL** (local instance or hosted Postgres)

### 1. Install dependencies

```bash
pnpm install
```

`postinstall` automatically runs `prisma generate`.

### 2. Configure environment variables

Copy `env.example` to `.env`:

```bash
cp env.example .env
```

| Variable            | Required   | Description                                                                                                                          |
| ------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`      | Yes        | PostgreSQL connection string. URL-encode any special characters in the password.                                                     |
| `GEMINI_API_KEY`    | Yes        | Google Gemini API key for the interviewer, voice room, and question generation.                                                      |
| `ANTHROPIC_API_KEY` | Production | Anthropic API key for the `evaluator` role (`claude-opus-5`). In development, omitting this falls back to `gemini/gemini-3.8-flash`. |
| `LOOP_USER_EMAIL`   | No         | Email for the single-user auth stub (defaults to `owner@loop.local`).                                                                |
| `EVALUATOR_MODEL`   | No         | Optional override in `provider/model` format (e.g. `gemini/gemini-3.8-flash`).                                                       |
| `GEMINI_LIVE_MODEL` | No         | Optional override for the Gemini Live realtime voice model (defaults to `gemini-3.8-live`).                                          |
| `CRON_SECRET`       | Production | Bearer token required by `/api/cron/report-jobs` in production (`Authorization: Bearer <CRON_SECRET>`).                              |

### 3. Migrate and seed the database

```bash
pnpm db:migrate
pnpm db:seed
```

`pnpm db:seed` validates the authored curriculum graph (cycles, orphans, unresolved dependencies) and upserts all 6 topics, 61 concepts, and the authored seed interview questions.

### 4. (Optional) Generate and approve additional questions

```bash
# Generate questions for all concepts (or filter by topic)
pnpm db:seed:questions
pnpm db:seed:questions -- --topic system-design

# Review and approve/reject generated questions interactively
pnpm approve
pnpm approve -- --topic system-design --kind INTERVIEW
```

Unapproved generated questions can still be drawn as a fallback when a concept has no approved question, but their proficiency deltas apply at half weight.

### 5. Run the dev server

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Commands

```bash
# Development & build
pnpm dev                          # Start Next.js dev server on :3000
pnpm build                        # Production build + TypeScript checks
pnpm start                        # Run production server

# Quality checks
pnpm test                         # Run full Tier 1 test suite (Vitest, no model calls)
pnpm test path/to/file.test.ts    # Run a single test file
pnpm vitest run -t 'test name'    # Run a single test by name
pnpm test:watch                   # Watch mode
pnpm lint                         # ESLint (enforces vendor-SDK import boundary)
pnpm format                       # Format with Prettier
pnpm format:check                 # Check formatting
npx tsc --noEmit                  # Typecheck only

# Database & content
pnpm db:migrate                   # Run Prisma migrations (dev)
pnpm db:generate                  # Regenerate Prisma client
pnpm db:seed                      # Seed topics, concepts, and authored questions
pnpm db:seed:questions            # LLM-generate questions for concepts
pnpm approve                      # Interactive CLI to approve/reject generated questions

# Live provider verification (makes real API calls)
pnpm exec jiti scripts/verify-persona.ts
pnpm exec jiti scripts/verify-voice.ts
```

---

## Testing Strategy

Loop splits testing into two tiers ([ADR 0011](docs/adr/0011-two-tier-testing.md)):

- **Tier 1 — Correctness (every commit):** Fast, deterministic Vitest tests with **zero live model calls**. Covers the curriculum graph, proficiency arithmetic, interview state machine, abandonment/resumption rules, verdict engine, Zod schemas, question store, job runner, and UI components.
- **Tier 2 — Quality gates (on demand):** Slow, model-dependent checks for evaluator judgement (score variance within ±1 across 5 runs at temperature 0, golden transcript ranking, rubric anchoring), triggered when evaluation prompts or model routing change.

---

## Documentation

When reading project docs, follow this precedence (highest first):

1. [`docs/adr/0001`–`0013`](docs/adr/) — Architectural decisions; authoritative over everything else.
2. [`docs/loop-prd.md`](docs/loop-prd.md) — Product scope, user stories, module boundaries, and testing strategy.
3. [`CONTEXT.md`](CONTEXT.md) — Canonical domain glossary (`Concept`, `Assessed`, `Practice`, `partial`, `Readiness Verdict`, etc.).
4. [`DESIGN.md`](DESIGN.md) — Load-bearing UI constraints and screen semantics.
5. [`docs/loop-implementation-plan.md`](docs/loop-implementation-plan.md) — **Superseded historical reference**; contradicted by the ADRs in several places and retained only for history.

---

## License

Loop is licensed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). You may use, study, modify and redistribute it, but if you distribute a modified version or run one as a network service, you must make its complete source available under the same license.
