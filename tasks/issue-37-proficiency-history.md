# Issue #37 — Proficiency history: retain score movement over time

Branch: `37-proficiency-history`
Brief: GitHub Issue #37 · decisions: `docs/adr/0002-proficiency-model.md`, `docs/adr/0008-no-job-runner-phase-1.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0010-abandoned-sessions.md`, `docs/adr/0011-two-tier-testing.md`

## Tasks

- [x] 1. Create feature branch `37-proficiency-history` and task log (`tasks/issue-37-proficiency-history.md`).
- [x] 2. Add `ProficiencyEventSource` enum and `ProficiencyEvent` model to `prisma/schema.prisma` and run Prisma migration (`20261215164553_add_proficiency_event`).
- [x] 3. Extend `src/lib/proficiency/types.ts` with proficiency history, evidence, and filter types/constants.
- [x] 4. Implement pure history & evidence logic (`src/lib/proficiency/history.ts`).
- [x] 5. Wire atomic `ProficiencyEvent` writes in `src/lib/proficiency/service.ts`, add DB query helpers in `src/lib/proficiency/history-service.ts`, and export via `src/lib/proficiency/index.ts`.
- [x] 6. Update `src/lib/evaluator/evaluator.ts` and `src/lib/tutor/service.ts` to pass session context and commit `ProficiencyEvent` writes inside their existing transactions.
- [x] 7. Add `GET /api/proficiency/history` route (`src/app/api/proficiency/history/route.ts`).
- [x] 8. Write and update Tier-1 tests (`history.test.ts`, `history-service.test.ts`, `service.test.ts`, `evaluator.test.ts`, `tutor/service.test.ts`, `api/proficiency/history/route.test.ts`) with zero model calls.
- [x] 9. Verify `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm format`, and `pnpm build`, and update Review section.

## Review

### 1. Architectural Decisions & Implementation Details

- **Append-only `ProficiencyEvent` log with before/after snapshots (`prisma/schema.prisma`, `prisma/migrations/20261215164553_add_proficiency_event/migration.sql`):**
  - Stores one `ProficiencyEvent` per `UserConceptProficiency` write across all write paths (`INTERVIEW_REPORT`, `TUTOR_QUIZ`, `TUTOR_ARTICULATION`).
  - Records `scoreBefore` (`Float?` — `null` when previously unassessed per ADR-0002, never `50`), `scoreAfter` (`Float`), `delta` (`Float`), `sessionId` (`String?`, `onDelete: SetNull`), session-class flags (`practice`, `partial`, `baseline`, `approved`), and Zod-validated `evidence` (`Json`).
- **Atomic transaction guarantees (`src/lib/proficiency/service.ts`, `src/lib/evaluator/evaluator.ts`, `src/lib/tutor/service.ts`):**
  - `buildProficiencyUpserts` returns both `userConceptProficiency.upsert(...)` operations and `proficiencyEvent.createMany(...)` in the same operation list, so `evaluateSession` commits `Report`, `ReportJob`, `Session`, `UserConceptProficiency`, and `ProficiencyEvent` in a single `prisma.$transaction([...])`.
  - `applyReportToProficiencies` delegates to `buildProficiencyWritePlan` and commits both upserts and `proficiencyEvent.createMany` atomically (`$transaction` on root client, `Promise.all` when inside a caller transaction).
  - `buildTutorProficiencyUpsert` returns `eventOperation` and `operations: [operation, eventOperation]`, which `advanceLessonSession` spreads into its existing `prisma.$transaction([...])`.
- **Practice & partial distinguishability (`src/lib/proficiency/history.ts`, `src/lib/proficiency/history-service.ts`, `src/app/api/proficiency/history/route.ts`):**
  - `practice`, `partial`, `baseline`, and `approved` sit directly on `ProficiencyEvent`.
  - `filterProficiencyEvents`, `reconstructConceptHistory`, `reconstructTopicHistory`, `getUserProficiencyEvents`, and `GET /api/proficiency/history` exclude `practice` and `partial` by default (`excludePractice: true`, `excludePartial: true`) while surfacing `excludedCounts` and supporting explicit opt-in parameters (`includePractice`, `includePartial`, `includeBaseline`, `sources`, `since`, `until`).
  - `reconstructTopicHistory` mirrors `calculateTopicReadiness` semantics: unassessed concepts stay excluded until first measured, untouched concepts carry forward their latest assessed score (including across `since` boundaries), and multi-concept `INTERVIEW_REPORT` writes sharing a `sessionId` collapse into one atomic topic point.

### 2. Retention & Growth Policy

- **Policy:** Append-only retention with no automatic TTL/pruning in Phase 1 ([[adr-0008]]: no background compaction jobs until volume demands them).
- **Growth bound:** An intense daily user running 2 interviews (~5 concepts each) and 2 tutor lessons (~3 concepts x 1.5 writes each) every day produces ~7,000 rows/year (~3–4 MB/year including indexes and `evidence` JSON; ~20 MB over 5 years).
- **Per-row & query bounds:** Evidence notes/summaries are truncated at `MAX_EVIDENCE_NOTE_LENGTH = 500` characters (never storing transcripts or model answers). Composite indexes `@@index([userId, conceptId, createdAt])`, `@@index([userId, createdAt])`, and `@@index([sessionId])` keep lookups fast, and `getUserProficiencyEvents` caps `take` via `DEFAULT_PROFICIENCY_EVENTS_LIMIT = 1000` and `MAX_PROFICIENCY_EVENTS_LIMIT = 5000`.

### 3. Verification Evidence

- **Prisma migration & client:** `20261215164553_add_proficiency_event` applied cleanly to `loop_dev`; `pnpm db:generate` succeeded.
- **`pnpm test`:** **109 test files passed (109), 961 tests passed (961)** with zero model calls (including new Tier-1 suites `src/lib/proficiency/history.test.ts`, `src/lib/proficiency/history-service.test.ts`, and `src/app/api/proficiency/history/route.test.ts`, plus expanded coverage in `src/lib/proficiency/service.test.ts`, `src/lib/evaluator/evaluator.test.ts`, and `src/lib/tutor/service.test.ts`).
- **`pnpm lint`:** Passed with 0 errors and 0 warnings.
- **`npx tsc --noEmit`:** Passed with 0 errors.
- **`pnpm build`:** Next.js production build succeeded, compiling `/api/proficiency/history`.
