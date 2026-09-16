# Issue #14 — Abandonment, resumption, partial evaluation

Branch: `14-abandonment-resumption`  
Brief: GitHub Issue #14 · decisions: `docs/adr/0010-abandoned-sessions.md`, `docs/adr/0008-no-job-runner-phase-1.md`, `docs/adr/0005-voice-first-interviewer.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0011-two-tier-testing.md`

---

## Decisions taken up front

Settled before implementation. Do not re-open these during the work.

- **D-1 — `ABANDONED` added to `SessionStatus` ([[adr-0010]]):**
  The Prisma enum gains an `ABANDONED` member. Currently `SessionStatus` is `ACTIVE | COMPLETED | FAILED`. The evaluator already derives `isPartial` from `completionReason === 'MANUAL_END'` or `status !== 'COMPLETED'` — once `ABANDONED` exists, sessions swept by the cron read unambiguously as partial without relying on inference from `completionReason`. The evaluator's `isPartial` derivation is updated to include `status === 'ABANDONED'`.

- **D-2 — Session schema additions: `mode`, `transportLostAt`, `resumable` ([[adr-0010]]):**
  - `mode SessionMode @default(TEXT)` — new enum `TEXT | VOICE` persisted as a column on `Session` (not on `SessionConfig`). The config describes *what* the interview covers; the mode describes *how* it's conducted.
  - `transportLostAt DateTime?` — written by the client calling `POST /api/sessions/[id]/voice/disconnect` when the WebSocket drops (`onclose`/`onerror`). Null for text sessions and for connected voice sessions. The sweep measures the 3-minute window from this timestamp.
  - `resumable Boolean @default(false)` — computed and written by the sweep when abandoning: `true` for voice sessions within the window, `false` for text and for deliberate ends. Consumed by the UI to show/hide the resume affordance.

- **D-3 — Timeout values are constants, not config ([[adr-0010]]):**
  - Voice: `VOICE_ABANDONMENT_WINDOW_MS = 3 * 60 * 1000` (3 minutes from `transportLostAt`).
  - Text: `TEXT_ABANDONMENT_WINDOW_MS = 30 * 60 * 1000` (30 minutes from last message `createdAt`).
  - Both are named exports from `src/lib/session/abandonment.ts`, testable and greppable.

- **D-4 — "Substantive answer" definition ([[adr-0010]]):**
  The issue explicitly requires a definition richer than "message count". An answer is **substantive** if it is a `USER` message with `content.trim().length >= 50` characters (roughly one sentence of reasoning) **or** if the interviewer accepted the turn as answered (the state machine transitioned from `ASKING → ANSWERED` or the user replied to a `PROBING` turn). The state machine's `answerCount` field — already written on every terminal path — counts answers that triggered a valid transition, so it implicitly excludes garbage. **The character-length floor is the backup**: it catches the edge case where three single-word replies each trigger a valid transition. `isSubstantiveAnswer(content, transitionOccurred)` encodes this and is unit-tested.

- **D-5 — Cron sweep extended, not replaced ([[adr-0008]]):**
  The existing `sweepReportJobs()` in `src/lib/evaluator/jobs.ts` is for report jobs only. A new `sweepAbandonedSessions()` runs in the same cron route (`/api/cron/report-jobs`), before the report job sweep. It queries `ACTIVE` sessions past their timeout window, marks them `ABANDONED`, writes `resumable`, and conditionally enqueues a `ReportJob` when the substantive answer threshold (≥3) is met. Cron stays at `*/5 * * * *` — the 3-minute voice window is a grace period for reconnection, not a hard cleanup deadline.

- **D-6 — Resumption is rehydration, not a new session ([[adr-0010]]):**
  Resuming a voice session means: (1) verify `session.resumable === true` and `session.status === 'ABANDONED'`, (2) flip `status` back to `ACTIVE`, clear `transportLostAt`, set `resumable = false`, (3) rehydrate the state machine from persisted `session.state` (or message replay via `rehydrateInterviewState`), (4) return the existing transcript and state to the client. The voice room reconnects to a new Gemini Live session with the same persona and conversation history. No new `Session` row is created. Exposed as `POST /api/sessions/[id]/resume`.

- **D-7 — Deliberate end is not resumable ([[adr-0010]]):**
  `POST /api/sessions/[id]/end` already writes `completionReason: 'MANUAL_END'` and `status: 'COMPLETED'`. Completed sessions are never resumable. The sweep never touches `COMPLETED` sessions.

- **D-8 — Tier-1 testing only, no model calls ([[adr-0011]]):**
  All tests are deterministic with mocked Prisma. State machine transitions for abandonment and resumption are tested via the pure `next()` reducer. The sweep logic is tested with time-controlled fixtures. No Tier-2 quality gates are in scope.

- **D-9 — UI included: resume affordance and session state indicators ([[adr-0010]], DESIGN.md §7):**
  Resumability must be "visually obvious without explanation." This slice includes: (1) a Resume button on the dashboard/session history for resumable sessions, (2) visual distinction between normal, practice, partial, and abandoned sessions in the session list, (3) integration with the dark-first graphite/cobalt design system. The interview room itself is not changed — the resume flow returns the user to the room with rehydrated state.

---

## Tasks

- [x] 1. **Database schema & migration** (`prisma/schema.prisma`):
      - Add `ABANDONED` to `SessionStatus` enum.
      - Add `SessionMode` enum (`TEXT`, `VOICE`).
      - Add to `Session`: `mode SessionMode @default(TEXT)`, `transportLostAt DateTime?`, `resumable Boolean @default(false)`.
      - Add index `@@index([status, mode, updatedAt])` for sweep queries.
      - AC: `pnpm db:migrate` applies migration cleanly.

- [x] 2. **Abandonment constants & substantive answer definition** (`src/lib/session/abandonment.ts`):
      - Export `VOICE_ABANDONMENT_WINDOW_MS`, `TEXT_ABANDONMENT_WINDOW_MS`, `MIN_SUBSTANTIVE_ANSWERS` (3), `MIN_SUBSTANTIVE_LENGTH` (50).
      - Implement `isSubstantiveAnswer(content: string, validTransition: boolean): boolean`:
        - Returns `true` if `validTransition === true` AND `content.trim().length >= 50`.
        - Returns `true` if `content.trim().length >= 50` even without a valid transition flag (fallback for counting from messages directly).
      - Implement `countSubstantiveAnswers(opts)` that counts substantive answers from the persisted state's `answerCount` (primary) or from messages (fallback), honouring the character-length floor.
      - Implement `isSessionAbandoned(session, now?)` returning `{ abandoned: boolean; resumable: boolean }` based on mode, timeouts, and `transportLostAt`.
      - AC: Pure functions, no I/O, no Prisma dependency.

- [x] 3. **Tier-1 unit tests for abandonment logic** (`src/lib/session/abandonment.test.ts`):
      - `isSubstantiveAnswer` accepts 50+ char answers with valid transitions, rejects short answers.
      - `isSessionAbandoned` correctly identifies: text session idle > 30 min, voice session with `transportLostAt` > 3 min ago, voice session within window as resumable, text session never resumable.
      - `countSubstantiveAnswers` counts correctly from state and from messages with length filter.
      - Edge: session with exactly 3 substantive answers triggers evaluation.
      - Edge: session with 3 one-word replies (< 50 chars each) does NOT meet threshold.
      - AC: All deterministic, no I/O.

- [x] 4. **Abandonment sweep service** (`src/lib/session/sweep.ts`):
      - Implement `sweepAbandonedSessions(opts?)`:
        - Queries `ACTIVE` sessions where:
          - Mode `TEXT`: last message `createdAt` < `now - TEXT_ABANDONMENT_WINDOW_MS`.
          - Mode `VOICE`: `transportLostAt` is not null AND `transportLostAt` < `now - VOICE_ABANDONMENT_WINDOW_MS`.
        - For each matched session:
          - Loads `session.state` to extract `answerCount`, falling back to counting messages.
          - Marks `status = 'ABANDONED'`, writes `endedAt = now()`, writes `resumable` (true for voice, false for text).
          - If substantive answer count ≥ 3: enqueues a `ReportJob` via `enqueueReportJob(sessionId)`.
        - Returns `{ sweptCount, evaluatedCount, errors }`.
      - Accepts `signal?: AbortSignal` for cron timeout integration.
      - AC: Atomically transitions status and conditionally enqueues evaluation.

- [x] 5. **Tier-1 sweep tests** (`src/lib/session/sweep.test.ts`):
      - Text session idle > 30 min → `ABANDONED`, not resumable.
      - Voice session with `transportLostAt` > 3 min → `ABANDONED`, resumable.
      - Voice session with `transportLostAt` < 3 min → NOT swept (still in grace window).
      - Session with ≥ 3 substantive answers → `ReportJob` enqueued.
      - Session with < 3 substantive answers → `ABANDONED` but no `ReportJob`.
      - Session already `COMPLETED` → not touched.
      - Session already `FAILED` → not touched.
      - Batch size and `AbortSignal` respected.
      - AC: All deterministic with mocked Prisma.

- [x] 6. **Integrate sweep into cron route** (`src/app/api/cron/report-jobs/route.ts`):
      - Import `sweepAbandonedSessions` from `@/lib/session/sweep` (or barrel `@/lib/session`).
      - Run abandonment sweep BEFORE report job sweep — abandoned sessions produce new report jobs, which the subsequent `sweepReportJobs()` then picks up in the same cron tick.
      - Add abandonment sweep results to the JSON response: `{ abandoned: { swept, evaluated }, reports: { swept, completed, failed } }`.
      - AC: Cron route runs both sweeps sequentially, abandonment first.

- [x] 7. **Tier-1 cron route integration tests** (`src/app/api/cron/report-jobs/route.test.ts`):
      - Verify abandonment sweep runs before report sweep.
      - Verify response shape includes both sweep results.
      - Existing authorization and error masking tests still pass.

- [x] 8. **State machine: `ABANDON` event** (`src/lib/interview/machine.ts`):
      - Add `InterviewEvent`: `| { type: 'ABANDON' }`.
      - Add `CompletionReason`: `'ABANDONED'`.
      - `next(state, { type: 'ABANDON' })`:
        - Transitions to `SCORING` with `isCompleted: true`, `completionReason: 'ABANDONED'`.
        - Only valid from `ASKING`, `ANSWERED`, or `PROBING` (the active phases).
        - On already-completed state: idempotent, returns same state.
      - Resumption is handled at the service layer by rehydrating from messages — no `RESUME` event in the reducer. The messages still reflect the pre-abandonment conversation, so `rehydrateInterviewState` reconstructs the correct mid-interview state.
      - AC: Pure, deterministic, no I/O.

- [x] 9. **Tier-1 state machine tests for abandonment** (`src/lib/interview/machine.test.ts`):
      - `ABANDON` from `ASKING` → `SCORING` with `completionReason: 'ABANDONED'`.
      - `ABANDON` from `ANSWERED` → `SCORING`.
      - `ABANDON` from `PROBING` → `SCORING`.
      - `ABANDON` on already-completed → idempotent (returns same state).

- [x] 10. **Transport loss recording** (`src/app/api/sessions/[id]/voice/disconnect/route.ts`, `src/lib/interview/service.ts`):
      - Implement `recordTransportLoss(sessionId, userId)` in service layer:
        - Writes `transportLostAt = now()` on the session (only if `status === 'ACTIVE'` and `mode === 'VOICE'`).
        - Does NOT change session status — the sweep handles that.
      - Expose as `POST /api/sessions/[id]/voice/disconnect`, called by the client when WebSocket `onclose`/`onerror` fires.
      - AC: Idempotent — subsequent calls update `transportLostAt` to the latest disconnection time.

- [x] 11. **Tier-1 transport loss tests** (`src/app/api/sessions/[id]/voice/disconnect/route.test.ts`):
      - Records `transportLostAt` on active voice session.
      - Rejects on non-voice session (400).
      - Rejects on non-active session (409).
      - Idempotent on repeated calls.
      - Rejects wrong user (403).

- [x] 12. **Resume service** (`src/lib/interview/service.ts`):
      - Implement `resumeInterviewSession(opts: { sessionId, userId })`:
        - Validates: `session.status === 'ABANDONED'`, `session.resumable === true`, `session.userId === userId`.
        - Updates: `status = 'ACTIVE'`, `transportLostAt = null`, `resumable = false`.
        - Rehydrates state machine from `session.state` or messages via `rehydrateInterviewState`.
        - Returns session state, config, and existing transcript (messages ordered by `createdAt`).
        - Throws `SessionError('NOT_RESUMABLE')` if `resumable === false` or status is not `ABANDONED`.
      - AC: Session goes back to `ACTIVE` and can accept new `advanceInterviewSession` calls.

- [x] 13. **Resume API route** (`src/app/api/sessions/[id]/resume/route.ts`):
      - `POST /api/sessions/[id]/resume` → calls `resumeInterviewSession`.
      - Returns session state, config, transcript, and `isResumed: true`.
      - Error responses: 404 (not found), 403 (forbidden), 409 (not resumable / not abandoned).
      - AC: Client can reconnect voice session using the returned state.

- [x] 14. **Tier-1 resume tests** (`src/lib/interview/service.test.ts`, `src/app/api/sessions/[id]/resume/route.test.ts`):
      - Successful resume of abandoned+resumable session.
      - Rejects resume of non-resumable abandoned session (409).
      - Rejects resume of COMPLETED session (409).
      - Rejects resume of ACTIVE session (409).
      - Rejects resume by wrong user (403).
      - After resume, `advanceInterviewSession` works normally.
      - AC: All deterministic with mocked Prisma.

- [x] 15. **Evaluator integration — partial flag for abandoned sessions** (`src/lib/evaluator/evaluator.ts`):
      - Update `isPartial` derivation to include `session.status === 'ABANDONED'`:
        ```ts
        const isPartial =
          session.status === 'ABANDONED' ||
          session.status !== 'COMPLETED' ||
          parsedState?.completionReason === 'MANUAL_END';
        ```
      - Verify that the proficiency model excludes partial reports from the Readiness Verdict (this should already work via existing `practice` exclusion logic — verify and add explicit abandoned-partial test if needed).
      - AC: Abandoned sessions with ≥ 3 substantive answers produce `partial: true` reports and update proficiency.

- [x] 16. **Tier-1 evaluator tests for abandoned partial** (`src/lib/evaluator/evaluator.test.ts`):
      - Session with `status: 'ABANDONED'` produces `partial: true` report.
      - Session with `status: 'ABANDONED'` and < 3 substantive answers: no report job enqueued (tested at sweep level), but if evaluator is called anyway, it still produces a partial report.
      - Proficiency deltas from partial reports apply correctly.
      - AC: Deterministic, mocked model.

- [x] 17. **Update session creation for voice mode** (`src/lib/interview/service.ts`, voice route):
      - `createInterviewSession` accepts an optional `mode` parameter, defaulting to `'TEXT'`.
      - The voice room route passes `mode: 'VOICE'` when creating a voice-backed session.
      - Text sessions default to `mode: 'TEXT'` (the Prisma default).
      - AC: Voice sessions are identifiable by `session.mode`.

- [x] 18. **Session list/detail API: expose `resumable` and `mode`** (existing session routes):
      - Include `resumable`, `mode`, and `transportLostAt` in session API responses (`GET /api/sessions`, `GET /api/sessions/[id]`).
      - Session list endpoint filters or flags resumable sessions for the dashboard.
      - AC: Client has all data needed to render the resume affordance.

- [x] 19. **UI: session history indicators & resume affordance** (`src/app/`, components):
      - **Session list / history:** Add visual badges for session classes — `Normal`, `Practice`, `Partial` (abandoned+evaluated), `Abandoned` (not enough answers). Use subtle distinct colours from the cobalt palette per DESIGN.md §7.
      - **Resumable indicator:** Abandoned voice sessions with `resumable: true` show a prominent `Resume` button (cobalt accent, high contrast against graphite ground). The button is the primary action for that session row, not hidden behind a menu.
      - **Non-resumable abandoned:** Show as ended, no resume button, with the `Partial` or `Abandoned` badge.
      - **Dashboard next-action:** If a resumable session exists, it should surface as a next action: "Resume your interrupted session" above the normal "Start interview" action.
      - **DESIGN.md compliance:** Dark-first, no decoration, no "Great job!", no streak counters. The resume button conveys state, not encouragement.
      - AC: Three session classes (normal, practice, partial) visually distinct at a glance. Resumable sessions have an obvious resume affordance.

- [x] 20. **Full verification suite:**
      - Run `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm build`.
      - Verify all existing tests still pass (especially evaluator, state machine, cron route, and session route tests).
      - AC: Green CI.

---

## Out of scope

- Analytics on abandonment rates (explicitly excluded by issue).
- Resumption of text sessions after their 30-minute window (explicitly excluded).
- Voice room WebRTC/WebSocket reconnection logic (the voice seam's `connect` handles this; we record transport loss and provide the resume API).
- LiveKit / SFU infrastructure.

---

## Review

### Decisions & Changes Landed
1. **Schema**: Added `ABANDONED` to `SessionStatus`, created `SessionMode` enum (`TEXT`, `VOICE`), added `mode`, `transportLostAt`, `resumable` to `Session`, and created composite index `@@index([status, mode, updatedAt])`.
2. **Domain Logic**: Created `src/lib/session/abandonment.ts` defining `VOICE_ABANDONMENT_WINDOW_MS` (3 min), `TEXT_ABANDONMENT_WINDOW_MS` (30 min), `MIN_SUBSTANTIVE_ANSWERS` (3), `MIN_SUBSTANTIVE_LENGTH` (50 chars), `isSubstantiveAnswer`, `countSubstantiveAnswers`, and `isSessionAbandoned`.
3. **State Machine**: Extended `InterviewEvent` with `{ type: 'ABANDON' }`, added `ABANDONED` to `CompletionReason`, handled `ABANDON` in `next()` pure reducer transitioning to `SCORING` with `completionReason: 'ABANDONED'` idempotently.
4. **Sweep Service**: Created `src/lib/session/sweep.ts` implementing `sweepAbandonedSessions()` which sweeps stale active sessions by mode, updates status/resumability atomically, and conditionally enqueues `ReportJob` when $\ge 3$ substantive answers exist.
5. **Cron Integration**: Updated `/api/cron/report-jobs` to run `sweepAbandonedSessions` prior to `sweepReportJobs` in the same tick.
6. **Transport Loss & Voice Reconnection**: Added `recordTransportLoss()` service and `POST /api/sessions/[id]/voice/disconnect` route.
7. **Resumption**: Implemented `resumeInterviewSession()` service and `POST /api/sessions/[id]/resume` route which flips status back to `ACTIVE`, clears transport loss, sets `resumable: false`, rehydrates state, and returns active transcript.
8. **Evaluator Partial Flag**: Explicitly included `session.status === 'ABANDONED'` in `isPartial` computation, preserving evaluation results for proficiency progression while excluding partials from the Readiness Verdict.
9. **UI**: Updated `HistorySessionItem` and `interview-history.tsx` to display prominent `Resume` tags for resumable voice sessions alongside the session class markers.

### Verification Evidence
- `pnpm test`: All 58 test files passed (618 tests).
- `pnpm lint`: Clean (0 errors, 0 warnings).
- `npx tsc --noEmit`: Clean (0 type errors).
- `pnpm build`: Next.js 16 production build succeeded with static & dynamic routes compiled.
