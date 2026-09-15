# Issue #10 — Baseline interview: seed assessed state, active topic selection

Branch: `10-baseline-interview`  
Brief: GitHub Issue #10 · decisions: `docs/adr/0001-hybrid-curriculum.md`, `docs/adr/0002-proficiency-model.md`, `docs/adr/0003-evaluator-trust.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0008-no-job-runner-phase-1.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0010-abandoned-sessions.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0012-stopping-condition.md`, `docs/adr/0013-design-first-open-design.md`

---

## Decisions taken up front

Settled with the user before planning. Do not re-open these during implementation.

- **D-1 — Measurement, not training ([[adr-0002]], [[adr-0009]]):** The baseline interview is an onboarding measurement instrument. It marks covered concepts as `assessed: true` and seeds their initial proficiency scores.
- **D-2 — Fixed difficulty and style ([[adr-0009]]):** Difficulty is locked to `DEFAULT_DIFFICULTY = 3` and cannot adapt. Style is locked to `'big tech'` (neutral, structured). Practice mode is strictly forbidden (`practice: false`).
- **D-3 — Active topics persist on `User`, replacing `targetRole` (Brief, confirmed):** `activeTopics String[] @default([])` is added to `User` in `prisma/schema.prisma`. `targetRole` remains omitted. A new user starts with `activeTopics: []` until explicitly selected during onboarding.
- **D-4 — Question distribution & session budget (confirmed):** The baseline interview asks exactly 1 question per selected active topic (capped at 3–4 questions total; 2 questions if only 1 topic is selected).
- **D-5 — Probing depth (confirmed):** `probeBudget = 1` per question (1 follow-up probe to verify multi-turn reasoning before moving to the next topic question), keeping the full baseline interview to ~6–8 turns.
- **D-6 — Concept activation on neutral answers (confirmed):** Any concept tested by an asked baseline question is marked `assessed: true`. If the Evaluator emits strengths, score moves `50 -> 60`; if gaps, score moves `50 -> 40/45/47.5`; if neutral (no strength or gap), the score is confirmed at baseline `50.0`. Concepts not asked in the baseline remain `assessed: false` and render as unknown (`null`).
- **D-7 — In-place Doorway onboarding state (confirmed):** When `/` detects the user has no completed baseline session, it renders the onboarding state (*"Establish your first interview baseline"* per `designs/loop-visual-foundation.html`), offering active topic multi-select checkboxes and a primary action *"Start baseline interview"*. Once completed, `/` presents the standard interview setup screen scoped to active topics.
- **D-8 — Evaluator multi-topic concept scope (confirmed):** In `evaluateSession`, when a session is a baseline session, concepts in scope are dynamically expanded across all `config.activeTopics`.
- **D-9 — Pure scoring arithmetic untouched:** Scoring functions from Issue #8 (`calculateProportionalDelta`, `applyReportOutcome`, `calculateTopicReadiness`) already handle proportional deltas and baseline activation from 50.0.

---

## Tasks

- [x] 1. Database schema & migration (`prisma/schema.prisma`):
      - Add `activeTopics String[] @default([])` to `User` model.
      - Add `baseline Boolean @default(false)` to `Session` model.
      - Add index `@@index([userId, baseline])` to `Session` model.
      - Verify `targetRole` is absent from `schema.prisma`.
      - Run `pnpm db:migrate` creating migration `add_active_topics_and_baseline`. _(S)_
- [x] 2. Active topics service & API routes (`src/lib/curriculum/active-topics.ts`, `src/app/api/user/topics/route.ts`):
      - Implement `getUserActiveTopics(userId, db?)` and `setUserActiveTopics(userId, topicIds, db?)`.
      - Validate topic IDs against `TOPIC_IDS` using Zod schema.
      - Implement API routes `GET /api/user/topics` and `PUT /api/user/topics`.
      - Tier-1 unit tests for active topics service and API endpoints. _(M)_
- [x] 3. Session config baseline typing & validation (`src/lib/session/config.ts`, `types.ts`):
      - Extend `SessionConfig` with `baseline: boolean` and `activeTopics?: string[]`.
      - Extend `sessionConfigInputSchema` and `sessionConfigSchema` to parse and validate baseline inputs:
        - When `baseline: true`: `difficulty` defaults to 3, `practice` must be false, `style` defaults to `'big tech'`, and `activeTopics` must have 1–6 valid topic IDs.
      - Tier-1 unit tests in `src/lib/session/config.test.ts`. _(S)_
- [x] 4. Baseline question selection & state machine orchestration (`src/lib/questions/service.ts`, `src/lib/interview/service.ts`, `machine.ts`):
      - Add `getAvailableQuestionForActiveTopics(activeTopics, opts)` to select candidate questions across active topics (preferring approved questions).
      - In `createInterviewSession`: when `input.baseline === true`, pick opening question from active topics, set probe budget to 1, and initialize state.
      - In `advanceInterviewSession`: when probe is exhausted on a question, pick an unasked question from the next active topic until the question quota (1 per topic, max 4) is reached.
      - Record exposure atomically at serve time.
      - Tier-1 unit tests in `src/lib/interview/service.test.ts`. _(L)_
- [x] 5. Evaluator multi-topic scoping & baseline concept activation (`src/lib/evaluator/evaluator.ts`, `src/lib/proficiency/service.ts`):
      - In `evaluateSession`: if `session.baseline === true`, load concepts across all `config.activeTopics`.
      - In proficiency write-through: ensure all asked concepts in the session are marked `assessed: true` (at 50.0 if neutral, or updated if strengths/gaps exist).
      - Concepts not touched remain `assessed: false` (unknown, readiness `null`).
      - Tier-1 unit tests in `src/lib/evaluator/evaluator.test.ts` and `src/lib/proficiency/service.test.ts`. _(M)_
- [x] 6. Doorway UI & active topic selection integration (`src/app/page.tsx`, `src/app/start-interview.tsx`):
      - Update `src/app/page.tsx` to check for completed baseline session and load active topics.
      - In `src/app/start-interview.tsx`:
        - If no baseline session: render onboarding view (*"Establish your first interview baseline."*), topic multi-select checkboxes, and *"Start baseline interview"*.
        - On submit: save active topics and create baseline session.
        - If baseline completed: render standard interview doorway, scoping topic options to the user's active topics.
      - Adhere strictly to `DESIGN.md` (dark theme, linear density, calm room, no congratulatory copy).
      - Tier-1 unit tests in `src/app/start-interview.test.tsx`. _(M)_
- [x] 7. Verification & Review:
      - Run `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm build`.
      - Fill out `## Review` section with architectural details and testing evidence. _(S)_

---

## Out of scope

- Full multi-step onboarding wizard with timeline/experience questionnaires (deferred per brief).
- Readiness verdict calculation and display (later slice).
- Proficiency dashboard screen (later slice).
- Dynamic difficulty derivation for regular mock interviews (handled in separate issue).
- SM-2 scheduler background jobs (Phase 2 per [[adr-0002]]).

---

## Review

### Changes Summary
1. **Schema & Migration (`prisma/schema.prisma`):**
   - Added `activeTopics String[] @default([])` to the `User` model, persisting user-chosen curriculum topics directly.
   - Added `baseline Boolean @default(false)` and `@@index([userId, baseline])` to `Session`.
   - Migration `20260915053822_add_active_topics_and_baseline` applied to Postgres.
2. **Active Topics Module & API (`src/lib/curriculum/active-topics.ts`, `src/app/api/user/topics/route.ts`):**
   - Implemented `getUserActiveTopics` and `setUserActiveTopics` with validation against `TOPIC_IDS`.
   - Added `GET` and `PUT` endpoints at `/api/user/topics` for querying and updating active topics.
3. **Session Configuration (`src/lib/session/config.ts`, `types.ts`):**
   - Extended `SessionConfig` with `baseline: boolean` and optional `activeTopics: string[]`.
   - When `baseline: true`: enforces `difficulty = 3`, `style = 'big tech'`, `practice = false`, `probeBudget = 1`, and `turnCap = 16` (to accommodate up to 4 questions with 1 probe each: 4 turns per question).
   - Validates that `activeTopics` is non-empty when `baseline: true`.
   - Updated labels in `src/lib/session/labels.ts`.
4. **Question Selection & Orchestration (`src/lib/questions/service.ts`, `src/lib/interview/service.ts`, `machine.ts`):**
   - Implemented `getAvailableQuestionForActiveTopics` to select questions across active topics, prioritizing approved authored questions and honoring abort signals.
   - In `createInterviewSession`: handles baseline creation, selecting initial question from active topics.
   - In `advanceInterviewSession` & `machine.ts`: advances to unasked active topics once a question's probe is exhausted, properly tracking target question count (up to 4 topics or 2 for single-topic) during rehydration and orchestration, ending with `TURN_CAP_REACHED`.
5. **Evaluator Multi-Topic Scoping & Neutral Concept Seeding (`src/lib/evaluator/evaluator.ts`, `src/lib/proficiency/service.ts`):**
   - In `evaluateSession`: if `session.baseline || config.baseline`, loads concepts across all `config.activeTopics`. Throws `SessionConfigError('STALE_CONFIG')` if baseline config lacks `activeTopics`.
   - In `buildProficiencyUpserts`: accepts `baselineConceptIds`. Any concept tested during baseline that produced neither strengths nor gaps is activated at `50.0` with `assessed: true`. Concepts outside the baseline questions remain unassessed.
6. **Doorway UI (`src/app/page.tsx`, `src/app/start-interview.tsx`):**
   - In `page.tsx`: checks whether user has completed a baseline interview and loads `user.activeTopics`.
   - In `start-interview.tsx`:
     - When `!hasBaseline`: renders the onboarding doorway (*"Establish your first interview baseline."*), topic multi-select checkboxes (`TopicCheckboxes`), and a *"Start baseline interview"* submit button.
     - On submit: updates active topics via `PUT /api/user/topics` with `{ activeTopics: selectedTopics }` payload, and starts baseline session via `POST /api/sessions`.
     - When `hasBaseline`: renders standard interview doorway with Topic choices scoped to `activeTopics`, falling back to all topics if `activeTopics` has no matching valid topics.
     - Strictly complies with `DESIGN.md` (calm room, dark theme, no celebratory/forbidden copy).

### Verification Evidence
- `npx tsc --noEmit`: 0 errors.
- `pnpm lint`: 0 warnings, 0 errors.
- `pnpm test`: 37 test files, 429 tests passing (100% pass rate across unit, DOM, and integration tests).
- `pnpm build`: Next.js 16 production build succeeded, all static/dynamic routes compiled.

