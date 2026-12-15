# Issue #22 — Tutor engine: articulate-first, branching on proficiency

Branch: `22-tutor-engine`
Brief: GitHub Issue #22 · decisions: `docs/adr/0004-tutor-articulation-first.md`, `docs/adr/0002-proficiency-model.md`, `docs/adr/0003-evaluator-trust.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0011-two-tier-testing.md`

## Tasks

- [x] 1. Create feature branch `22-tutor-engine` and task log (`tasks/issue-22-tutor-engine.md`).
- [x] 2. Document the articulation grading rubric decision (`docs/tutor-articulation-rubric.md`).
- [x] 3. Implement pure curriculum lesson path planner (`src/lib/curriculum/path.ts`, exported via `src/lib/curriculum/index.ts`) and tests (`src/lib/curriculum/path.test.ts`).
- [x] 4. Extend proficiency scoring & service for articulation outcomes (`src/lib/proficiency/types.ts`, `scoring.ts`, `service.ts`, `index.ts`, `scoring.test.ts`) and add `UNKNOWN_CONCEPT` to `src/lib/session/errors.ts`.
- [x] 5. Build Tutor engine core (`src/lib/tutor/types.ts`, `machine.ts`, `grader.ts`, `prompt.ts`, `service.ts`, `view.ts`, `index.ts`).
- [x] 6. Build `/api/lessons` REST/SSE routes (`src/app/api/lessons/route.ts`, `[id]/route.ts`, `[id]/messages/route.ts`, `[id]/end/route.ts`).
- [x] 7. Guard existing interview-only queries against `LESSON` sessions (`src/lib/session/sweep.ts`, `src/lib/dashboard/service.ts`, `src/lib/interview/service.ts`).
- [x] 8. Write comprehensive Tier-1 unit and route tests (`src/lib/tutor/*.test.ts`, `src/app/api/lessons/**/*.test.ts`, `sweep.test.ts`, `dashboard/service.test.ts`).
- [x] 9. Verify `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm format`, and `pnpm build`, and update Review section.

## Review

### 1. Architectural Decisions & Implementation Details

- **Articulation Grading Rubric Decision (`docs/tutor-articulation-rubric.md`):**
  - Chose a **dedicated 3-tier categorical rubric** (`STRONG` | `SHAKY` | `GAP`) for single-concept interactive articulation grading rather than reusing the Evaluator's 4×(1–10) + `overall` multi-concept report rubric.
  - Qualitative criteria remain calibrated to the Evaluator's senior bar (`src/lib/evaluator/prompt.ts`: `correctness` ≥ 6, unprompted `tradeoffs` ≥ 6, concise ~90s `communication` ≥ 7) while reducing token overhead and boundary jitter on the interactive `grader` hot path (`gemini/gemini-3.8-flash` at `temperature: 0` with JSON Schema, Zod validation, and 1 retry).
  - **Honest stability caveat:** As noted in `docs/tutor-articulation-rubric.md`, empirical variance gating for articulation grading is deferred to a follow-up Tier-2 quality gate slice (explicitly out of scope for #22).
- **Curriculum Lesson Path Planner (`src/lib/curriculum/path.ts`):**
  - `getLessonPath` (aliased as `getPath`) strictly excludes unassessed concepts (`assessed !== true`), selects up to `maxConcepts` lowest-scoring assessed concepts (`score asc, interviewW desc, id asc`) so strong roots never crowd out weak leaves, and orders them via Kahn's topological sort over induced **direct and transitive** `dependsOn` edges prioritized by `minSubtreeScore asc`.
  - `getFallbackRootPath` provides a root-first topological fallback only when a topic has 0 assessed concepts, keeping `getLessonPath` pure and honest.
- **Proficiency Updates (`src/lib/proficiency/types.ts`, `scoring.ts`, `service.ts`):**
  - Added `ARTICULATION_STRONG` (`0.05`), `ARTICULATION_SHAKY` (`0.05`), and `ARTICULATION_GAP` (`0.10`) in `EVIDENCE_FACTORS`, `applyArticulationOutcome` (pure, with ADR-0001 unapproved half-weight support), and `buildTutorProficiencyUpsert` for single-transaction commits alongside messages and session state.
  - `ARTICULATION_GAP` (`0.10` negative) writes immediately on fallback to `EXPLAIN` so a subsequent quiz recovery (`+0.05`) cannot net higher than the pre-gap score.
- **Tutor State Machine, Prompting, Grader, Service & Routes (`src/lib/tutor/`, `src/app/api/lessons/`):**
  - Pure `stepLesson` / `initLessonState` / `selectStartingMode` in `src/lib/tutor/machine.ts`: unassessed concepts (`assessed: false`, even with DB default `score: 50`) always enter `EXPLAIN`; assessed concepts `>= 50` enter `ARTICULATE`-first.
  - Falls back to `EXPLAIN` (`FALLBACK_TO_EXPLAIN`) when an articulation reveals a real `GAP`; re-explains once with a different analogy on shaky check-ins (`RE_EXPLAIN_AND_REQUIZ`) or offers one refinement pass (`CRITIQUE_AND_REFINE`) on shaky articulations, then notes the gap and moves on rather than lecturing; enforces `turnCap` by forcing `RECAP` (`knownWell` / `toReview`).
  - `buildTutorSystemPrompt` keeps the system prefix byte-identical across turns (`ADR-0007` prompt caching), placing volatile turn directives on the final user turn.
  - `advanceLessonSession` supports both synchronous JSON (`POST /api/lessons/[id]/messages`) and SSE streaming (`Accept: text/event-stream` emitting `grade`, `delta`, `done`, `error`), capturing `AsyncGenerator` `TokenUsage` returns accurately via explicit `.next()` iteration.
- **Session Isolation Guards (`src/lib/session/sweep.ts`, `src/lib/dashboard/service.ts`, `src/lib/interview/service.ts`):**
  - `sweepAbandonedSessions` closes abandoned `LESSON` sessions as `ABANDONED` (`resumable: false`) without parsing `InterviewState` or enqueueing a `ReportJob`.
  - `getDashboardData` and `getInterviewHistoryData` filter `type: 'INTERVIEW'` so lessons never pollute Interview Trends or Interview History.
  - `getSessionWithConfig`, `advanceInterviewSession`, and `endInterviewSession` reject `LESSON` sessions with `SessionError('NOT_FOUND', ...)`.

### 2. Verification Evidence

- **`pnpm test`:** **100 test files passed (100), 898 tests passed (898)** with zero model calls (including new Tier-1 suites for `src/lib/curriculum/path.test.ts`, `src/lib/proficiency/scoring.test.ts`, `src/lib/tutor/{machine,grader,prompt,service}.test.ts`, `src/app/api/lessons/**/*.test.ts`, `src/lib/session/sweep.test.ts`, and `src/lib/dashboard/service.test.ts`).
- **`pnpm lint`:** Passed with 0 errors and 0 warnings (vendor-SDK import boundary intact).
- **`npx tsc --noEmit`:** Passed with 0 errors.
- **`pnpm build`:** Next.js production build succeeded cleanly, compiling `/api/lessons`, `/api/lessons/[id]`, `/api/lessons/[id]/messages`, and `/api/lessons/[id]/end`.
- **Live end-to-end smoke test (local Postgres + `claude-cli/sonnet` via `TUTOR_MODEL` / `GRADER_MODEL` / `PLANNER_MODEL`; `gemini-cli/default` in `.env` returned clean masked `503` while unauthenticated):**
  - `POST /api/lessons` (`{"conceptId":"cache-invalidation"}`, unassessed) → `201`, lazy-generated `QUIZ` question, opened in `EXPLAIN` / `EXPLAINING` with analogy + single check-in question.
  - `GET /api/lessons/[id]` → `200`; `GET /api/sessions/[id]` → `404` (interview isolation confirmed).
  - `POST /api/lessons/[id]/messages` with `Accept: text/event-stream` → `200` `text/event-stream`, emitted `grade` (`CORRECT`), `delta` (warm non-celebratory recap + nuance), and `done` (`status: COMPLETED`, `phase: RECAP`, `recap.knownWell` populated); Postgres recorded `Session.type = LESSON`, `tokensIn = 12653`, `tokensOut = 1323`, `UserConceptProficiency.score = 51.25` (`assessed = true`, exact ADR-0001 unapproved half-weight delta), and `0` `ReportJob` rows.
  - Second `POST /api/lessons` (`{"conceptId":"cache-invalidation"}`, now assessed at `51.25 >= 50`) → `201`, automatically branched to `ARTICULATE` / `ARTICULATING` with 90-second articulation prompt; `POST /api/lessons/[id]/end` → `200`, `COMPLETED`, structured `recap.toReview`, `0` `ReportJob` rows.
  - Smoke-test DB rows (`Session`, `Message`, `UserQuestionExposure`, `UserConceptProficiency`, and generated `Question` rows) cleaned up afterward to restore pre-smoke state.

### 3. Deliberately Out of Scope

- Lesson UI + gap-to-drill link (tracked in Issue #23).
- Tier-2 quality gate / variance harness for interactive articulation grading.
