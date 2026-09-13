# Issue #5 — Interview state machine: probing, limits, completion, persona robustness

Branch: `5-interview-state-machine`  
Brief: GitHub Issue #5 · decisions: `docs/adr/0005-voice-first-interviewer.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0011-two-tier-testing.md`

## Decisions taken up front

- **Pure reducer with no I/O ([[adr-0011]]):** The interview state machine is implemented as `next(state, event) -> state` with zero side-effects or async calls, ensuring 100% deterministic Tier-1 unit testability.
- **State machine lifecycle `(ASKING -> ANSWERED -> PROBING*)+ -> SCORING`:**
  - Topic questions start in `ASKING`.
  - Candidate answer moves state to `ANSWERED`.
  - Probe follow-up moves state to `PROBING` (`probesCount = 1`).
  - Candidate replies to probes keep state in `PROBING` until `probesCount == probeBudget`.
  - When probing completes, advances to next question (`ASKING`, `probesCount = 0`) or completes in `SCORING`.
- **Probe budget and turn cap stored in config:** Added as system-owned fields on `SessionConfig`, derived from `length`:
  - `quick`: 2 questions, max 1 probe/question, hard turn cap = 8 total turns.
  - `standard`: 3–4 questions, max 2 probes/question, hard turn cap = 16 total turns.
  - `deep`: 5 questions, max 3 probes/question, hard turn cap = 26 total turns.
- **Graceful completion on question bank exhaustion:** When all unique seed questions in the bank for the chosen topic have been completed and probed, the interview transitions to `SCORING`.
- **State persistence + pure rehydration ([[adr-0008]]):** State snapshot stored on `Session.state Json?` via Prisma migration, paired with a pure `rehydrateInterviewState({ config, messages, seedQuestions })` function.
- **Full-turn API orchestration:** `POST /api/sessions/[id]/messages` records the candidate answer, steps the machine, generates the interviewer response (`ASSISTANT`) with token/cost tracking, updates session state, and marks `COMPLETED` when transitioning to `SCORING`.
- **Persona robustness in cache-stable system prompt ([[adr-0007]]):** The interviewer redirects candidate questions (*"I'd like to hear your thinking on that"*), provides no hints, confirms/denies no answers mid-session, and reveals no solution content before the report.
- **Deliberately out of scope:** Evaluator and scoring (Issue #6), abandonment/resumption timeouts (later slice), voice (later slice), UI polish (later slice).

## Tasks

- [x] 1. Database schema & migration (`prisma/schema.prisma`):
      Add `state Json?` to `Session`.
      AC: `pnpm db:migrate` applies migration `add_session_state` cleanly.
- [x] 2. Session config limits (`src/lib/session/types.ts`, `config.ts`):
      Add `probeBudget` and `turnCap` schemas; derive defaults from `length`.
      AC: `parseSessionConfig` enforces and validates limits.
- [x] 3. Tier-1 unit tests for session config limits (`src/lib/session/config.test.ts`):
      Verify derivation and validation of `probeBudget` and `turnCap`.
- [x] 4. Define state machine types and pure reducer (`src/lib/interview/machine.ts`, `types.ts`):
      `ASKING -> ANSWERED -> PROBING* -> SCORING` lifecycle, `next(state, event) -> state`, probe budget and turn cap enforcement, pure `rehydrateInterviewState`.
      AC: pure reducer with zero I/O.
- [x] 5. Tier-1 unit tests for interview state machine (`src/lib/interview/machine.test.ts`):
      Every transition, probe limits per question, turn cap completion, invalid transitions, rehydration.
- [x] 6. Cache-stable prompt assembly hardening for persona robustness (`src/lib/interview/prompt.ts`):
      Redirect candidate questions ("I'd like to hear your thinking on that"), prohibit hints/feedback/solutions, maintain cache stability.
- [x] 7. Tier-1 prompt tests (`src/lib/interview/prompt.test.ts`):
      Verify persona rules and cache-stable invariant across turns.
- [x] 8. Interview service layer turn progression (`src/lib/interview/service.ts`):
      Integrate state machine into `createInterviewSession`, implement `advanceInterviewSession` orchestrating candidate answer -> machine step -> interviewer turn -> token/cost update.
- [x] 9. Tier-1 service tests (`src/lib/interview/service.test.ts`):
      Test turn progression, probing, turn cap completion, and question-shaped answer redirection.
- [x] 10. API route integration (`src/app/api/sessions/[id]/messages/route.ts`):
      Connect `POST /api/sessions/[id]/messages` to `advanceInterviewSession`, returning interviewer turn and completion status.
- [x] 11. Tier-1 route tests (`src/app/api/sessions/route.test.ts`):
      Test turn cycle, probe limits, and completion via API route.
- [x] 12. Minimal UI harness update (`src/app/page.tsx`):
      Support multiple turns, probe replies, phase indicators, and session completion display.
- [x] 13. Live persona verification script (`scripts/verify-persona.ts`):
      Verify real Gemini 3.8 Flash redirects on question-shaped answers without leaking solutions.
- [x] 14. Full verification suite:
      Run `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm build`.

## Review

### 1. Architectural Decisions & Implementation Details

- **State Machine Reducer (`src/lib/interview/machine.ts`):**
  - Designed as pure reducer `next(state, event): InterviewState` without side effects or I/O.
  - Implements the lifecycle: `(ASKING -> ANSWERED -> PROBING*)+ -> SCORING`.
  - Supports probing decision via `shouldProbe(state)` based solely on state: remaining probe budget (`probesCount < probeBudget`), and enough headroom for both the probe turn and the candidate's reply before the cap (`turnCount + 1 >= turnCap` stops probing). It does **not** inspect answer content — focal points reach the model through the prompt (`prompt.ts`), not the reducer.
  - Enforces per-question probe budget (`probesCount < probeBudget`) and hard turn cap (`turnCount >= turnCap` inside `next`), completing cleanly into `SCORING`.
  - Handles question bank exhaustion gracefully by transitioning to `SCORING` when all seed questions for a topic are completed.
  - Pure `rehydrateInterviewState({ config, messages, seedQuestions })` reconstructs the state machine deterministically from conversation history.

- **Schema & Config Evolution (`prisma/schema.prisma`, `src/lib/session/`):**
  - Added `state Json?` to `Session` in `prisma/schema.prisma` with clean migration `20260913062514_add_session_state`.
  - Added `probeBudget` and `turnCap` to `SessionConfig` derived from `length`:
    - `quick`: 1 probe/question, hard cap of 8 turns.
    - `standard`: 2 probes/question, hard cap of 16 turns.
    - `deep`: 3 probes/question, hard cap of 26 turns.
  - Backward compatibility ensured via `.transform` in `sessionConfigSchema` to derive missing limits for legacy config records.

- **Interviewer Persona Robustness (`src/lib/interview/prompt.ts`):**
  - Hardened system prompt with strict rules:
    - Never confirm or deny correctness during the session.
    - Never provide hints, suggestions, or partial answers.
    - If the candidate asks a question or asks for guidance, redirect immediately: *"I'd like to hear your thinking on that"*.
    - Maintain neutral, professional interviewer tone without cheerleading or scoring mid-session.
  - Cache stability preserved: system instructions remain bit-for-bit invariant across conversation turns.

- **Full-Turn Service & Route Orchestration (`src/lib/interview/service.ts`, `src/app/api/sessions/[id]/messages/route.ts`):**
  - `advanceInterviewSession` wraps candidate answer recording, state machine transition, interviewer model generation (or skipping when transitioning to `SCORING`), token & cost accounting, and session status updates inside atomic operations.
  - Marks `Session.status = COMPLETED` when the session transitions to `SCORING`.
  - Typed error handling for `SessionError` (`NOT_FOUND`, `FORBIDDEN`, `NOT_ACTIVE`, `EMPTY_CONTENT`), `StateMachineError`, and `ModelResponseError`/`ModelUnavailableError` (with retry hints).

- **UI Harness (`src/app/page.tsx`):**
  - Dialogue stream rendering candidate answers and interviewer questions/probes with concept pills.
  - Real-time turn counter, phase badge, and cumulative token/cost tracking.
  - Concluded session banner when reaching `SCORING`.

### 2. Verification Evidence

- **Tier-1 Unit Tests:** 115 tests passing across 11 test suites (`pnpm test`) with zero network model calls:
  - `src/lib/interview/machine.test.ts`: 20 tests passing.
  - `src/lib/interview/service.test.ts`: 17 tests passing.
  - `src/lib/interview/prompt.test.ts`: 3 tests passing.
  - `src/lib/session/config.test.ts`: 14 tests passing.
  - `src/app/api/sessions/route.test.ts`: 19 tests passing.
  - All existing curriculum, routing, and verification tests passing.
- **Lint:** ESLint passing with 0 errors and 0 warnings (`pnpm lint`). Model seam restricted imports strictly verified.
- **TypeScript:** `npx tsc --noEmit` passing with 0 errors.
- **Production Build:** `pnpm build` (Next.js webpack build) succeeds with static and dynamic routes compiled.
- **Live Persona Verification (`scripts/verify-persona.ts`):** Standalone script to test Gemini 3.8 Flash live behavior against question-shaped candidate answers with rate limit retry handling.
