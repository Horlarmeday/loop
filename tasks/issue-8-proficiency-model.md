# Issue #8 — Gaps and strengths become proficiency: assessed state, proportional deltas

Branch: `8-proficiency-model`  
Brief: GitHub Issue #8 · decisions: `docs/adr/0001-hybrid-curriculum.md`, `docs/adr/0002-proficiency-model.md`, `docs/adr/0003-evaluator-trust.md`, `docs/adr/0008-no-job-runner-phase-1.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0010-abandoned-sessions.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0013-design-first-open-design.md`

## Decisions taken up front

- **Explicit `assessed` state ([[adr-0002]]):** `UserConceptProficiency` carries `assessed: Boolean @default(false)`. Unassessed concepts are strictly excluded from readiness averages and render as unmeasured/unknown (`null`), never as 50 or 0.
- **Proportional bounded deltas ([[adr-0002]]):** Score moves a fraction of the remaining distance toward the bound:
  - Correct/Strength: `score += (100 - score) * k`
  - Wrong/Gap: `score -= score * k`
  Scores naturally remain within [0, 100] with asymptotic damping (gains are large at 50, small at 85).
- **Evidence-scaled $k$ factors (confirmed):**
  - Interview strength: $k = 0.20$ (matching the ADR-0002 example of moving 50 to 60 and 85 to 88)
  - Interview gap (high severity): $k = 0.20$
  - Interview gap (medium severity): $k = 0.10$
  - Interview gap (low severity): $k = 0.05$
  - Quiz correct: $k = 0.05$
  - Quiz wrong: $k = 0.05$
- **Half-weight rule for unapproved questions ([[adr-0001]]):** When `isApproved === false`, $k_{\text{eff}} = k / 2$, halving the score impact of unreviewed generated questions.
- **Sequential multi-occurrence processing (confirmed):** Multiple outcomes for the same concept in a report are applied sequentially in order (strengths first, then gaps), updating the score step-by-step.
- **Bidirectional interview writes ([[adr-0002]]):** Reports carry validated concept-level strengths and gaps. Strengths raise concept proficiency; gaps lower it according to severity.
- **Unassessed concept baseline & activation:** Unassessed concepts have baseline 50.0. The first recorded outcome (strength, gap, or quiz) transitions `assessed: false -> true` and computes the new score starting from 50.0. Concepts untouched in an interview remain unassessed.
- **Readiness calculation (`calculateTopicReadiness`) (confirmed):** Pure function calculating the unweighted arithmetic mean score across all assessed concepts in a topic. If zero concepts are assessed, score is `null` (unknown/unmeasured).
- **SM-2 schema columns present, quality mapping helper included ([[adr-0002]]) (confirmed):** Schema includes `reps`, `easeFactor`, `intervalDays`, `nextReviewAt`. The pure quality mapping function (`mapOutcomeToSm2Quality`) is implemented and unit-tested in this slice; the daily scheduler itself is deferred to Phase 2.
- **HTTP API routes deferred (confirmed):** Strictly out of scope until the dashboard slice; this slice focuses on schema, migration, pure scoring arithmetic, service methods, and evaluator write-through.
- **Pure scoring module:** `src/lib/proficiency/scoring.ts` contains zero database imports and zero side effects, making it 100% testable in Tier 1.
- **Atomic evaluator write-through:** When `evaluateSession` creates a `Report`, concept strengths and gaps write through to `UserConceptProficiency` within the same Prisma transaction.

## Tasks

- [x] 1. Database schema & migration (`prisma/schema.prisma`):
      - Add `UserConceptProficiency` model with `userId`, `conceptId`, `score` (Float @default(50.0)), `assessed` (Boolean @default(false)), `reps` (Int @default(0)), `easeFactor` (Float @default(2.5)), `intervalDays` (Int @default(0)), `nextReviewAt` (DateTime @default(now())), and timestamps.
      - Add composite unique constraint `@@unique([userId, conceptId])` and indexes `@@index([userId, assessed])`, `@@index([conceptId])`.
      - Add relations in `User` and `Concept` models with `onDelete: Cascade`.
      - AC: `pnpm db:migrate` generates and applies migration cleanly.
- [x] 2. Proficiency types and pure scoring module (`src/lib/proficiency/types.ts`, `src/lib/proficiency/scoring.ts`):
      - Define outcome types (`QuizOutcome`, `InterviewStrengthOutcome`, `InterviewGapOutcome`, `ReportOutcome`).
      - Implement `calculateProportionalDelta({ currentScore, k, isPositive, isApproved })`.
      - Implement `applyQuizOutcome({ currentScore, assessed, correct, isApproved })`.
      - Implement `applyReportOutcome({ currentProficiencies, report, isApproved })`.
      - Implement `calculateTopicReadiness({ topicId, conceptIds, proficiencies })`.
      - Implement `mapOutcomeToSm2Quality(outcome)` per ADR-0002 table.
      - AC: All functions are pure, deterministic, with zero I/O.
- [x] 3. Tier-1 unit tests for scoring arithmetic (`src/lib/proficiency/scoring.test.ts`):
      - Proportional delta tests at range boundaries (0, 1, 50, 85, 99, 100).
      - Verify asymptotic damping (moving 50->60 is easy, 85->88 is hard).
      - Interview strengths raise score; gaps lower score by severity (high > medium > low).
      - Unapproved question half-weight rule ($k/2$) verification.
      - Sequential processing of multiple outcomes for the same concept.
      - Unassessed concept activation (`assessed: false -> true`) and baseline transition.
      - Topic readiness excludes unassessed concepts; returns `null` when 0 concepts assessed.
      - SM-2 quality mapping matches ADR-0002 specification.
- [x] 4. Proficiency repository & service layer (`src/lib/proficiency/service.ts`, `src/lib/proficiency/index.ts`):
      - Implement `getUserProficiencies(userId, conceptIds?)`.
      - Implement `getTopicReadiness(userId, topicId)`.
      - Implement `applyReportToProficiencies(tx, { userId, report, isApproved? })` for transactional report write-through.
- [x] 5. Tier-1 unit tests for proficiency service (`src/lib/proficiency/service.test.ts`):
      - Verify transactional updates with mocked Prisma.
      - Verify upsert logic for new vs existing concept proficiency rows.
      - Verify readiness computation with database-queried concepts.
- [x] 6. Evaluator report write-through integration (`src/lib/evaluator/evaluator.ts`):
      - Update `evaluateSession` to include proficiency updates in the `prisma.$transaction`.
      - Ensure strengths and gaps from sanitized report write through to `UserConceptProficiency`.
      - Ensure idempotent behavior if report was previously evaluated.
- [x] 7. Evaluator integration tests update (`src/lib/evaluator/evaluator.test.ts`):
      - Verify evaluator test mocks handle proficiency upserts.
      - Verify report strengths and gaps produce proficiency rows.
- [x] 8. Full verification suite:
      - Run `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm build`.
      - Complete Review section in task document.

## Out of scope

- The SM-2 review scheduler and review queue background job (Phase 2 per ADR-0002)
- Baseline onboarding interview implementation (later slice)
- Dashboard UI and proficiency visualization (later slice)
- Dynamic session difficulty derivation from proficiencies (later slice)
- Tutor quiz engine execution path (later slice)
- HTTP API routes for proficiency/readiness (deferred to dashboard slice)

## Review

### 1. Architectural Decisions & Implementation Details

- **Database Schema & Migration (`prisma/schema.prisma`):**
  - Added `UserConceptProficiency` model with `userId`, `conceptId`, `score` (Float @default(50.0)), `assessed` (Boolean @default(false)), and SM-2 columns (`reps`, `easeFactor`, `intervalDays`, `nextReviewAt`).
  - Added composite unique constraint `@@unique([userId, conceptId])` and indexes `@@index([userId, assessed])`, `@@index([conceptId])`.
  - Added cascading relations in `User` and `Concept` models.
  - Migration `20260913145545_add_user_concept_proficiency` applied cleanly to Postgres.

- **Pure Scoring Engine (`src/lib/proficiency/scoring.ts`, `src/lib/proficiency/types.ts`):**
  - Implemented `calculateProportionalDelta(score, k, isPositive, isApproved)`. Bounded between [0, 100], asymptotic damping (moving 50->60 vs 85->88).
  - Scaled evidence factors confirmed:
    - Interview strength: $k = 0.20$
    - Interview gap (high): $k = 0.20$
    - Interview gap (medium): $k = 0.10$
    - Interview gap (low): $k = 0.05$
    - Quiz correct/wrong: $k = 0.05$
    - Unapproved question modifier: $k_{\text{eff}} = k / 2$ per ADR-0001
  - Pure sequential processing: `applyReportOutcome` applies strengths first, then gaps sequentially, updating the score step-by-step.
  - Concept activation: unassessed concepts start at baseline 50.0 and transition to `assessed: true` upon first recorded outcome.
  - Topic readiness: `calculateTopicReadiness` computes unweighted arithmetic mean of assessed concepts in the topic. Strictly excludes unassessed concepts; returns `score: null` when 0 concepts are assessed.
  - Pure SM-2 mapping: implemented `mapOutcomeToSm2Quality` matching ADR-0002 quality table (5, 3, 1).

- **Proficiency Service & Evaluator Write-Through (`src/lib/proficiency/service.ts`, `src/lib/evaluator/evaluator.ts`):**
  - Built `getUserProficiencies`, `getTopicReadiness`, `buildProficiencyUpserts`, and `applyReportToProficiencies`.
  - Integrated report write-through directly into `evaluateSession` via `buildProficiencyUpserts`: when `Report` is persisted, all concept strengths and gaps write through to `UserConceptProficiency` inside the same atomic `prisma.$transaction`.
  - Idempotent: returning an existing report bypasses duplicate proficiency writes.

### 2. Testing Evidence

- **Pure Scoring Unit Tests (`src/lib/proficiency/scoring.test.ts`):**
  - 22 tests verifying boundary behavior (0, 1, 50, 85, 99, 100), asymptotic dampening, gap severity scaling, half-weight rule for unapproved questions, quiz outcomes, unassessed baseline fallbacks, deduplication of concept IDs, sequential report outcome application, and topic readiness.
- **Service Layer Tests (`src/lib/proficiency/service.test.ts`):**
  - 10 tests verifying database queries, empty array concept filters, readiness computation with database-queried concepts, `buildProficiencyUpserts`, and transactional atomic upserts.
- **Evaluator Integration Tests (`src/lib/evaluator/evaluator.test.ts`):**
  - 7 tests verifying that evaluation passes write concept strengths and gaps through to `userConceptProficiency.upsert`, and cached evaluations bypass writes.
- **Full Verification Suite:**
  - `pnpm test`: 20 test files passed, 204 tests passed (0 failures).
  - `pnpm lint`: 0 errors, vendor SDK boundaries strictly respected.
  - `npx tsc --noEmit`: 0 type errors.
  - `pnpm build`: production build passed with Turbopack/webpack, static and dynamic routes generated successfully.
