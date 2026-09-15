# Issue #34 — Expand seed question bank to sustain Standard and Deep interviews

Branch: `34-seed-questions`  
Brief: GitHub Issue #34 · decisions: `docs/adr/0001-hybrid-curriculum.md`, `docs/adr/0002-proficiency-model.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0011-two-tier-testing.md`

---

## 0. Context & Post-#33 Reframing

### The original issue premise
`SEED_QUESTIONS` (`src/lib/interview/questions.ts`) originally held 10 hand-authored questions across six topics:
- `system-design`: 2
- `frontend-internals`: 2
- `postgres`: 2
- `backend-rest-apis`: 2
- `nodejs`: 1
- `behavioral`: 1

Configured session turn caps are:
- `quick`: `probeBudget: 1`, `turnCap: 8`
- `standard`: `probeBudget: 2`, `turnCap: 16`
- `deep`: `probeBudget: 3`, `turnCap: 26`

When Issue #34 was filed, a topic running out of questions would hit `QUESTIONS_EXHAUSTED` and terminate prematurely mid-interview.

### What Issue #33 (PR #33) resolved
PR #33 merged lazy question generation: when a user exhausts cached questions for a concept, `getAvailableQuestionForConcept` generates a fresh batch on the fly via Gemini `planner`, saves them to Postgres with `approved: false`, and serves one. Therefore, interviews no longer crash or terminate unexpectedly mid-session due to question starvation.

### What remained true and defective
1. **Asymmetric seed distribution:** `nodejs` and `behavioral` had only 1 authored question each; the other 4 topics had 2.
2. **The Half-Weight Penalty Trap ([[adr-0001]], [[adr-0002]]):** Any session that serves an unapproved question records its proficiency updates at **half weight** ($k_{\text{eff}} = k / 2$).
   - A Standard interview with probe budget 2 requires ~3 questions to reach turn cap 16 ($1 \text{ ask} + 1 \text{ ans} + 2 \times [1 \text{ probe} + 1 \text{ ans}] = 6 \text{ turns/question}$).
   - A Deep interview with probe budget 3 requires ~4 questions to reach turn cap 26 ($1 \text{ ask} + 1 \text{ ans} + 3 \times [1 \text{ probe} + 1 \text{ ans}] = 8 \text{ turns/question}$).
   - On `nodejs` and `behavioral`, question 2 was **guaranteed** to be unapproved on day one, immediately cutting the session's proficiency delta in half.
   - Even on the other 4 topics, question 3 in a Standard or Deep interview fell back to unapproved lazy generation unless pre-generated and approved.
3. **Offline / Test resilience:** In unit tests or environments without a configured `GEMINI_API_KEY`, relying on lazy generation for turns 2–4 threw a model error unless questions were already seeded.
4. **Setup Screen Fairness (#32):** The setup screen offers all 6 topics as equal choices. Treating `nodejs` and `behavioral` as equal while they suffered guaranteed half-weight penalties on Standard/Deep was an unfair asymmetry.

---

## 1. Decisions taken up front

Settled with the user before implementation:

- **D-1: 4 authored questions per topic across all 6 topics (24 total).** Sized so that under maximum probe budget (3 probes per question = 8 turns per question), 4 questions cover $4 \times 8 = 32$ turns. This easily covers Deep's 26 turn cap without triggering lazy generation or the 50% proficiency delta penalty ($k_{\text{eff}} = k / 2$).
- **D-2: Explicit technical model answers.** All 24 questions in `SEED_QUESTIONS` carry explicit, structured `modelAnswer` strings directly on the object (along with `focalPoints`), providing the Interviewer prompt deep reference criteria and specific trade-offs for probing.
- **D-3: Concept bindings approved.** 14 new questions bind to:
  - `nodejs`: `node-streams-backpressure`, `node-process-thread-pool`, `node-memory-gc-debugging`
  - `behavioral`: `incident-ownership`, `driving-ambiguous-initiatives`, `managing-technical-debt`
  - `system-design`: `api-design`, `cache-stampede`
  - `frontend-internals`: `browser-rendering-pipeline`, `web-performance-vitals`
  - `postgres`: `pg-query-planner-explain`, `pg-mvcc-mechanics`
  - `backend-rest-apis`: `api-pagination-filtering`, `auth-tokens-oauth`
- **D-4: Setup screen retains all 6 topics.** Setup screen continues to present all 6 topics as equal choices.
- **D-5: Dual-layer test verification.** Test static question bank sufficiency (4+ questions per topic, valid concepts, non-empty modelAnswer, unique IDs) and simulated end-to-end Deep session sustainability (reaching turnCap 26 with 100% approved questions).

---

## 2. Question Bank Specification (24 Questions)

### Node.js (4 questions)
1. `seed-node-event-loop` (existing) — `node-event-loop-libuv`
2. `seed-node-streams-backpressure` (new) — `node-streams-backpressure`: High-throughput streaming data pipeline, handling backpressure between fast network sockets and slower file/database sinks, preventing buffer exhaustion.
3. `seed-node-threadpool-exhaustion` (new) — `node-process-thread-pool`: Libuv worker thread pool saturation caused by synchronous crypto or file operations starving DNS resolution and event processing.
4. `seed-node-gc-memory-leaks` (new) — `node-memory-gc-debugging`: V8 heap growth, diagnosing memory leaks in production services (retained listeners, unclosed timers, heap snapshots).

### Behavioral & Leadership (4 questions)
1. `seed-beh-conflict` (existing) — `conflict-resolution`
2. `seed-beh-incident-ownership` (new) — `incident-ownership`: Production incident response during a major Sev-1 outage, stakeholder communication, triage under pressure, and blameless postmortems.
3. `seed-beh-ambiguous-initiative` (new) — `driving-ambiguous-initiatives`: Leading an underspecified, multi-quarter architectural initiative from vague requirements to cross-team delivery.
4. `seed-beh-technical-debt` (new) — `managing-technical-debt`: Securing executive buy-in and executing critical technical debt paydown while maintaining product velocity.

### System Design (4 questions)
1. `seed-sys-cache-inv` (existing) — `cache-invalidation`
2. `seed-sys-scaling-reads` (existing) — `scaling-reads`
3. `seed-sys-api-contract-evolution` (new) — `api-design`: Designing resilient distributed APIs with cursor pagination, idempotent mutations under network retries, and backward-compatible schema deprecation.
4. `seed-sys-cache-stampede` (new) — `cache-stampede`: Preventing thundering herd / cache stampede outages when high-traffic keys expire or caches restart.

### Frontend Internals (4 questions)
1. `seed-fe-event-loop` (existing) — `js-event-loop`
2. `seed-fe-react-reconcile` (existing) — `react-reconciliation`
3. `seed-fe-rendering-pipeline` (new) — `browser-rendering-pipeline`: Eliminating layout thrashing and forced synchronous reflows on high-frequency UI interactions to optimize Interaction to Next Paint (INP).
4. `seed-fe-core-web-vitals` (new) — `web-performance-vitals`: Optimizing Largest Contentful Paint (LCP) and Cumulative Layout Shift (CLS) on high-traffic web apps with complex client hydration.

### PostgreSQL (4 questions)
1. `seed-pg-btree-index` (existing) — `pg-indexing-btree`
2. `seed-pg-concurrency` (existing) — `pg-concurrency-locking`
3. `seed-pg-query-planner-explain` (new) — `pg-query-planner-explain`: Analyzing `EXPLAIN (ANALYZE, BUFFERS)` output for slow queries caused by stale table statistics and misestimated row counts.
4. `seed-pg-mvcc-vacuum-bloat` (new) — `pg-mvcc-mechanics`: Diagnosing table and index bloat caused by high-volume `UPDATE` traffic, dead tuple accumulation, and autovacuum tuning for transaction ID wraparound.

### Backend & REST APIs (4 questions)
1. `seed-api-idempotency` (existing) — `api-idempotency`
2. `seed-api-rate-limit` (existing) — `api-rate-limiting`
3. `seed-api-keyset-pagination` (new) — `api-pagination-filtering`: Keyset / cursor pagination vs offset under concurrent real-time mutations.
4. `seed-api-jwt-revocation` (new) — `auth-tokens-oauth`: Stateless JWT authentication paired with secure token revocation, JWKS key rotation, and refresh token rotation.

---

## 3. Tasks

- [x] 1. Expand `SEED_QUESTIONS` in `src/lib/interview/questions.ts`:
      - Add modelAnswer to existing 10 questions.
      - Add 14 new authored questions with `id`, `topicId`, `conceptId`, `prompt`, `focalPoints`, and comprehensive `modelAnswer`.
      - AC: `SEED_QUESTIONS` contains exactly 24 questions, exactly 4 per topic, each pointing to a valid concept in `authoredCurriculum`. _(M)_
- [x] 2. Update database seeding script (`prisma/seed.ts`):
      - Ensure `prisma/seed.ts` upserts all 24 questions with `source: 'authored'` and `approved: true`.
      - Use question's authored `modelAnswer` directly.
      - AC: `pnpm db:seed` seeds all 24 authored questions into Postgres cleanly. _(S)_
- [x] 3. Write unit tests for question bank sufficiency and schema compliance (`src/lib/interview/questions.test.ts`):
      - Assert every topic in `SEED_TOPIC_IDS` has at least 4 authored questions.
      - Assert every question's `conceptId` exists in `authoredCurriculum` and belongs to its declared `topicId`.
      - Assert every question has non-empty `prompt`, `modelAnswer`, and at least 2 `focalPoints`.
      - Assert question IDs are unique.
      - AC: `pnpm test src/lib/interview/questions.test.ts` passes deterministically. _(S)_
- [x] 4. Add Deep interview sustainability simulation test (`src/lib/interview/service.test.ts`):
      - Test that every topic can complete a Deep interview (`length: 'deep'`, `turnCap: 26`, `probeBudget: 3`) drawing only from approved authored questions.
      - Assert `isSessionApproved` returns `true` for every completed session.
      - Assert `completionReason` is `TURN_CAP_REACHED`, never `QUESTIONS_EXHAUSTED`.
      - AC: Deep sessions across all 6 topics complete with full-weight proficiency validity. _(M)_
- [x] 5. Run full verification:
      - Run `pnpm test` (full Vitest suite).
      - Run `pnpm lint` (ESLint boundary check).
      - Run `npx tsc --noEmit` (TypeScript type check).
      - Run `pnpm build` (Next.js production build).
      - Record test results, decisions, and outcomes in Review section. _(S)_

---

## 4. Out of scope

- Modifying the state machine turn cap or probe budget formulas.
- Altering the lazy generation mechanism or half-weight penalty rule ([[adr-0001]]).
- Automated question generation UI.
- Expanding topics beyond the existing 6 shipped topics.

---

## 5. Review

### Architectural Review & Completed Work

1. **Authored Question Bank Expansion (`src/lib/interview/questions.ts`):**
   - Expanded `SEED_QUESTIONS` from 10 questions to 24 questions (4 questions for each of the 6 shipped topics: `system-design`, `frontend-internals`, `postgres`, `backend-rest-apis`, `nodejs`, `behavioral`).
   - Every question carries `id`, `topicId`, `conceptId`, `prompt`, `focalPoints`, and an explicit, in-depth `modelAnswer` string defining technical trade-offs, architecture, edge cases, and expected response elements.
   - Sizing guarantee: with `probeBudget: 3` and `turnCap: 26` for Deep interviews, 4 questions under full probing support up to 32 turns ($4 \times 8 = 32$). This guarantees that Quick, Standard, and Deep interviews run on 100% `approved: true` questions on day one without triggering lazy generation or the 50% proficiency delta penalty ($k_{\text{eff}} = k / 2$).

2. **Database Seeding (`prisma/seed.ts`):**
   - `prisma/seed.ts` upserts all 24 questions with `source: 'authored'` and `approved: true`.
   - Verified against PostgreSQL: upserted 6 topics, 61 concepts, and 24 authored questions cleanly.

3. **Question Bank Sufficiency Unit Tests (`src/lib/interview/questions.test.ts`):**
   - Implemented 7 Tier-1 unit tests:
     - Asserts all 6 topics have $\ge 4$ authored questions.
     - Asserts exactly 24 authored questions across 6 topics.
     - Asserts question count satisfies Deep session requirements ($\lceil \text{turnCap} / \text{turnsPerQuestion} \rceil = 4$).
     - Validates all question IDs are globally unique.
     - Validates all `conceptId` references exist in `authoredCurriculum` under their declared `topicId`.
     - Validates non-empty `prompt` (>30 chars), `modelAnswer` (>50 chars), and $\ge 2$ `focalPoints`.
     - Asserts `getSeedQuestion` and `getNextSeedQuestion` function deterministically.

4. **Deep Interview Sustainability Simulation Tests (`src/lib/interview/service.test.ts`):**
   - Added automated multi-turn simulation tests for Deep sessions (`turnCap: 26`, `probeBudget: 3`) across all 6 topics.
   - Proves every topic completes at turn 26 with `completionReason === 'TURN_CAP_REACHED'` and never `QUESTIONS_EXHAUSTED`.
   - Proves every question served comes from `SEED_QUESTIONS` (`approved: true`), preserving full-weight proficiency updates.

5. **Prompt Assembly Synchronization (`src/lib/interview/prompt.test.ts`):**
   - Updated prompt tests to verify that `assembleInterviewerPrompt` formats the explicit `modelAnswer` as `Model Answer & Key Technical Criteria:` for interviewer probing reference, while retaining fallback to focal points when `modelAnswer` is absent.

### Verification Evidence

- **Unit Tests:**
  - `pnpm test src/lib/interview/questions.test.ts`: 7 tests passed (100%).
  - `pnpm test src/lib/interview/service.test.ts`: 36 tests passed (100%).
  - `pnpm test src/lib/interview/prompt.test.ts`: 5 tests passed (100%).
  - Full suite (`pnpm test`): **34 test files passed, 391 tests passed, 0 failures**.
- **Type Checking:**
  - `npx tsc --noEmit`: 0 errors.
- **Linting:**
  - `pnpm lint`: 0 errors, 0 warnings (vendor SDK isolation strictly maintained).
- **Database Seeding:**
  - `pnpm db:seed`: Seeded 6 topics, 61 concepts, 24 authored questions.
- **Production Build:**
  - `pnpm build`: Compiled successfully with Next.js 16.3.4 (webpack), static & dynamic pages generated.

### Review Findings & Remediation
- **Finding 1 (Candidate Answer Attribution & Typing):** In `service.test.ts:1138`, simulation test previously attributed candidate turns to `currentState.currentQuestion.conceptId` after state progression. Updated to use `turnResult.userMessage.conceptId ?? null`, and exposed `conceptId?: string | null` on `AdvanceInterviewSessionResult.userMessage` to reflect database schema and prevent type divergence.
- **Finding 2 (Repository & Tree Hygiene):** Untracked `tasks/issue-10-baseline-interview.md` was removed from branch `34-seed-questions` to prevent accidental inclusion into PR #34.
- **Finding 3 (Explicit In-Memory Approval):** Every authored question in `SEED_QUESTIONS` now carries `approved: true` explicitly, preventing fallback inconsistencies where in-memory questions would default to `approved: undefined`, and covered by automated test assertions in `questions.test.ts`.

### Discovered Limitations & Deferred Items
- Once a single user has completed multiple interviews and exhausted all 4 authored questions for a topic, subsequent interviews will draw from pre-generated/approved DB questions or fall back to on-the-fly lazy generation. Batch expansion and approval via `pnpm db:seed:questions` and `pnpm approve --topic <id>` remain available to expand the bank further.
