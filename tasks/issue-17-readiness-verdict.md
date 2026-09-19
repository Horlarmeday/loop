# Issue #17 — Readiness verdict + calibration

Branch: `17-readiness-verdict`  
Brief: GitHub Issue #17 · decisions: `docs/adr/0002-proficiency-model.md`, `docs/adr/0003-evaluator-trust.md`, `docs/adr/0006-readiness-verdict.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0010-abandoned-sessions.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0013-design-first-open-design.md`

---

## 0. Context & Architectural Principles

- **Readiness is a falsifiable verdict, not a dashboard average ([[adr-0006]]):** Loop does not soften or soothe with comfortable percentages. It delivers an explicit pass / not-ready call per topic against a named external bar with the specific blocking reason attached.
- **Calibrated & anchored against senior interview bars ([[adr-0003]], [[adr-0006]]):** The verdict is judged against explicit external standards ("Senior system design loop at a big tech company"), evaluating whether the candidate meets senior expectations across depth, tradeoffs, correctness, and communication.
- **Pure derivation engine ([[adr-0011]], PRD §4):** `verdict(topic, proficiencies, sessions, outcomes) -> TopicVerdict` must be a pure, deterministic function with zero I/O, zero database dependencies, and zero LLM calls, testable in isolation within the Tier-1 test suite.
- **Separation from Proficiency module (PRD §4):** Kept in a dedicated module (`src/lib/verdict/`) separate from `src/lib/proficiency/` so calibration rules, bias thresholds, and session exclusions are testable in isolation.
- **Visible calibration caveat & sample size ([[adr-0006]], PRD §3.5):** Because real interview outcomes accumulate over months, verdicts are labeled `uncalibrated` from day one, displaying the sample size (`based on 0 real outcomes`), and biased toward "not ready" while sample size $n$ is small.
- **Strict session-class exclusions ([[adr-0009]], [[adr-0010]]):** Practice sessions (`practice: true`) and partial sessions (`report.partial: true`, `status: ABANDONED`, or manual early exits) are strictly excluded from the verdict calculation. A candidate cannot farm readiness with easy or incomplete sessions.
- **Falsifiable and structured to consume real interview outcomes (#19):** Real interview outcome capture belongs to #19, but this engine defines and consumes the outcome contract today so it is ready when data arrives.
- **UI is out of scope (#18):** Visual rendering of the verdict and trend line belongs to Issue #18. This slice provides the domain engine, service layer, and API contracts.

---

## 1. Decisions Taken Up Front (Confirmed with User)

- **D-1 — Dedicated Verdict Module (`src/lib/verdict/`):**
  - Implement the engine in `src/lib/verdict/` rather than burying it in `src/lib/proficiency/`.
  - Exports pure types, named bars, calculation engine, session filtering, and service methods.
- **D-2 — Named External Bars per Curriculum Topic (`src/lib/verdict/bars.ts`):**
  - Canonical senior bars confirmed for all 6 curriculum topics:
    - `system-design`: *"Senior system design loop at a big tech company"*
    - `frontend-internals`: *"Senior frontend systems & web architecture loop at a big tech company"*
    - `backend-rest-apis`: *"Senior backend architecture & distributed services loop at a big tech company"*
    - `nodejs`: *"Senior Node.js runtime & systems engineering loop at a tech company"*
    - `postgres`: *"Senior database architecture & query optimization loop at a tech company"*
    - `behavioral`: *"Senior engineering leadership & behavioural loop at a big tech company"*
  - Each bar definition carries the named bar label, target level (`senior`), description, and minimum performance expectations.
- **D-3 — Strict Session-Class Exclusion Pipeline:**
  - Mirrors the exclusion contract established in `src/lib/dashboard/service.ts`:
    - Exclude `s.practice === true`.
    - Exclude `s.report?.partial === true`, `s.status === 'ABANDONED'`, or `state.completionReason in ['MANUAL_END', 'ABANDONED']`.
    - Exclude sessions where `s.status !== 'COMPLETED'` or `s.report === null`.
  - Only full, completed, normal mock interviews count toward measured session volume, session score averages, and dimension consistency.
- **D-4 — Deterministic Pass / Not-Ready Evaluation Criteria (Strict Senior Bar):**
  - A topic passes (`status: 'PASS'`) if and only if **all 5** of the following senior criteria are met:
    1. **Concept Coverage:** At least **70%** of in-scope curriculum concepts in the topic are assessed (`assessed: true`).
    2. **Concept Proficiency Floor:** Zero assessed concepts below **70.0** (zero concepts active in the review queue / critical gaps).
    3. **Topic Proficiency Score:** The arithmetic mean of assessed concepts is $\ge \mathbf{75.0}$.
    4. **Measured Session Consistency:** At least **2** completed measured sessions, with average session score $\ge \mathbf{7.0} / 10$.
    5. **No Active Regression:** Latest measured session trend is not regressing (score drop $\le 0.4$, matching dashboard variance rules).
  - If any criterion fails, the verdict is `NOT_READY`.
- **D-5 — Prioritized Concrete Blocking Reasons:**
  - When `NOT_READY`, the engine selects the single most concrete, actionable blocking reason in priority order:
    1. *Coverage deficiency:* e.g. `"Insufficient topic coverage: 4 of 10 concepts remain unassessed in an interview."`
    2. *Critical concept gaps:* e.g. `"2 concepts below senior standard: Cache Invalidation (42.0), Consensus & Raft (55.0)."`
    3. *Session dimension weakness:* e.g. `"Tradeoffs dimension consistently below senior bar (5.5 / 10 across 2 measured sessions)."`
    4. *Topic score below threshold:* e.g. `"Topic proficiency (68.4 / 100) does not yet meet the senior bar of 75.0."`
    5. *Insufficient measured session volume (Small-n bias):* e.g. `"Insufficient full interview evidence: 1 of 2 required measured sessions completed."`
    6. *Active regression:* e.g. `"Recent score regression detected across recent measured sessions."`
- **D-6 — Calibration State & Small-n Bias:**
  - `sampleSize`: Count of real interview outcomes recorded for this topic ($n_{\text{real}}$).
  - Calibration status: `'uncalibrated'` ($n_{\text{real}} < 5$) vs `'calibrated'` ($n_{\text{real}} \ge 5$).
  - Small-sample bias: Requiring $\ge 2$ full mock sessions and zero gaps below 70.0 enforces safety against false "ready" verdicts.
  - Epistemic notice: Formatted label, e.g. `"Uncalibrated · based on 0 real outcomes"` (or `"Calibrated · based on N real outcomes"`).
- **D-7 — Real Interview Outcome Ingestion Contract:**
  - Define `RealInterviewOutcome` interface in `src/lib/verdict/types.ts`.
  - Service layer passes `outcomes: []` today, avoiding premature schema migrations until Issue #19.
  - When outcomes exist, engine calculates outcome agreement / accuracy against standing verdicts.
- **D-8 — API Surface (`src/app/api/verdicts/route.ts`):**
  - Endpoint `GET /api/verdicts` returning all in-scope topic verdicts for the authenticated user.
  - Optional `?topic=<id>` filter.

---

## 2. Tasks

- [x] 1. Define Verdict data contracts and named bars (`src/lib/verdict/types.ts`, `src/lib/verdict/bars.ts`):
      - Define `VerdictStatus` (`'PASS' | 'NOT_READY'`).
      - Define `CalibrationStatus` (`'uncalibrated' | 'calibrated'`).
      - Define `NamedBar`, `TopicVerdict`, `VerdictInput`, `RealInterviewOutcome`.
      - Define canonical `NAMED_BARS` map covering all 6 topics (`system-design`, `frontend-internals`, `backend-rest-apis`, `nodejs`, `postgres`, `behavioral`).
      - AC: Clean TypeScript types, comprehensive JSDoc explaining the senior criteria and epistemic honesty. _(S)_
- [x] 2. Implement pure session-class exclusion filter (`src/lib/verdict/filter.ts`, `src/lib/verdict/filter.test.ts`):
      - Implement `filterMeasuredSessions(sessions)` isolating full completed sessions from practice (`practice: true`) and partial (`report.partial: true`, `status: ABANDONED`, etc.) sessions.
      - Calculate session score via dimension arithmetic mean matching dashboard convention.
      - Tier-1 tests asserting practice and partial sessions are strictly excluded. _(S)_
- [x] 3. Implement pure verdict calculation engine (`src/lib/verdict/engine.ts`):
      - Implement `calculateTopicVerdict(input: VerdictInput): TopicVerdict`.
      - Implement coverage checks (70%), proficiency floor checks (70.0), session score aggregation (>= 7.0/10), regression checks (<= 0.4), and small-n bias (>= 2 sessions).
      - Implement prioritized blocking reason generation.
      - Implement calibration label formatting (`"Uncalibrated · based on N real outcomes"`).
      - AC: Pure function with 0 imports from database or LLM, 100% deterministic. _(M)_
- [x] 4. Tier-1 unit tests for verdict calculation engine (`src/lib/verdict/engine.test.ts`):
      - Test: Unassessed topic yields `NOT_READY` with coverage blocking reason.
      - Test: Partial coverage (< 70%) yields `NOT_READY` with unassessed concept count.
      - Test: Concept scores in review queue (< 70.0) yield `NOT_READY` naming the specific failing concepts.
      - Test: Low session dimension scores yield `NOT_READY` identifying the dimension.
      - Test: Insufficient full session count (< 2) yields `NOT_READY` due to small-n bias.
      - Test: Regressing session trend blocks pass.
      - Test: All criteria met yields `PASS` against the named bar.
      - Test: Calibration status correctly labels uncalibrated and formats sample size string.
      - Test: Real interview outcomes adjust calibration status when threshold is reached. _(M)_
- [x] 5. Implement Verdict service layer (`src/lib/verdict/service.ts`, `src/lib/verdict/service.test.ts`):
      - `getTopicVerdict(userId: string, topicId: string, db?: DbClient): Promise<TopicVerdict>`
      - `getUserVerdicts(userId: string, db?: DbClient): Promise<TopicVerdict[]>`
      - Integrates with `getConceptsByTopic`, `getUserProficiencies`, and user sessions.
      - Enforces practice and partial session exclusions.
      - Tier-1 unit tests with mocked Prisma database. _(M)_
- [x] 6. Implement API route (`src/app/api/verdicts/route.ts`, `src/app/api/verdicts/route.test.ts`):
      - `GET /api/verdicts` returns verdicts for the user's active topics (or all topics if baseline not completed).
      - Handles query param `?topic=<topicId>`.
      - Authenticates via `getCurrentUser`.
      - Tier-1 contract tests for successful responses, 401 unauthorized, and invalid topic handling. _(S)_
- [x] 7. End-to-end verification & review:
      - Run `pnpm test` (full Tier-1 suite).
      - Run `pnpm lint`, `pnpm format`, `npx tsc --noEmit`, `pnpm build`.
      - Fill out `## Review` section with architectural details and test evidence. _(S)_

---

## 3. Out of Scope

- Verdict UI rendering & visualization (#18 — next slice).
- Real interview outcome capture UI and submission endpoint (#19 — later slice).
- Automatic prompt tuning or model weight adjustments based on verdicts.
- User-customizable rubric weights or configurable difficulty overrides.

---

## 4. Review

### Architectural Decisions & Implementation Details

1. **Dedicated Verdict Module (`src/lib/verdict/`):**
   - Kept completely separate from `src/lib/proficiency/` per PRD architectural guidelines.
   - Houses domain types, canonical named bars, pure session filtering, pure calculation engine, and DB integration service.

2. **Canonical Named Bars (`src/lib/verdict/bars.ts`):**
   - Configured specific, senior-anchored external bars for all 6 curriculum topics:
     - `system-design`: *"Senior system design loop at a big tech company"*
     - `frontend-internals`: *"Senior frontend systems & web architecture loop at a big tech company"*
     - `backend-rest-apis`: *"Senior backend architecture & distributed services loop at a big tech company"*
     - `nodejs`: *"Senior Node.js runtime & systems engineering loop at a tech company"*
     - `postgres`: *"Senior database architecture & query optimization loop at a tech company"*
     - `behavioral`: *"Senior engineering leadership & behavioural loop at a big tech company"*

3. **Session-Class Exclusion Filter (`src/lib/verdict/filter.ts`):**
   - Strictly eliminates practice sessions (`practice === true` per ADR-0009), partial evaluations (`report.partial === true`, `status === 'ABANDONED'`, `MANUAL_END` per ADR-0010), and baseline onboarding sessions (`baseline === true`) from measured session evidence.
   - Computes chronological session scores as the arithmetic mean of the 4 evaluator dimensions (`correctness`, `depth`, `tradeoffs`, `communication`), matching dashboard conventions.

4. **Pure Verdict Engine (`src/lib/verdict/engine.ts`):**
   - Built as a pure, deterministic function `calculateTopicVerdict(input: VerdictInput): TopicVerdict` with 0 database or LLM imports.
   - Enforces the strict senior criteria:
     1. **Coverage:** $\ge 70\%$ of concepts assessed.
     2. **Concept Floor:** Zero concepts below $70.0$ (no concepts active in the review queue).
     3. **Topic Proficiency:** Mean assessed score $\ge 75.0$.
     4. **Session Consistency:** At least $2$ full completed sessions with average score $\ge 7.0 / 10$.
     5. **No Active Regression:** Score drop across measured sessions $\le 0.4$.
   - Prioritized, concrete blocking reason generation stating specific failing concept names, unassessed counts, or dimension deficiencies (stated, not implied).
   - Epistemic honesty & small-sample bias: Tracks real interview outcome sample size $n_{\text{real}}$, labeling as `"Uncalibrated · based on N real outcomes"` when $n_{\text{real}} < 5$, and enforcing the 2-session requirement to prevent premature false "ready" calls.

5. **Service Layer & API Endpoint (`src/lib/verdict/service.ts`, `src/app/api/verdicts/route.ts`):**
   - `getTopicVerdict(userId, topicId, db)` loads concept proficiencies and mock interview sessions, filters non-full sessions, and calls the pure engine.
   - `getUserVerdicts(userId, db)` scopes to user active topics if baseline is completed, or all topics otherwise. Loads user sessions once to avoid N+1 queries.
   - `GET /api/verdicts` serves user verdicts with support for `?topic=<topicId>` query filtering and authentication via `getCurrentUser`.

### Testing Evidence

- **`src/lib/verdict/filter.test.ts`**: 6 unit tests verifying practice, partial, and baseline exclusions, chronological sorting, and dimension parsing.
- **`src/lib/verdict/engine.test.ts`**: 11 unit tests verifying senior pass criteria, 0% coverage, partial coverage, concept floor failures with named failing concepts, small-sample bias (< 2 sessions), dimension score failures even with high overall average, unrounded score floor edge cases, score regressions, topic-isolated outcomes, and calibrated status at $n_{\text{real}} = 5$.
- **`src/lib/verdict/service.test.ts`**: 6 unit tests verifying database integration, single-query session reuse, and active topic scoping with fallback on invalid topic IDs.
- **`src/app/api/verdicts/route.test.ts`**: 5 unit tests verifying HTTP 200 list, single topic filter, 400 invalid topic, 401 unauthorized, and 500 masked error handling.
- **Full Test Suite (`pnpm test`)**: 65 test files passed, 695 tests passed (100% green).
- **TypeScript (`npx tsc --noEmit`)**: 0 errors.
- **Linter (`pnpm lint`)**: Clean, 0 restricted vendor SDK import violations.
- **Production Build (`pnpm build`)**: Compiled successfully, verified route `/api/verdicts`.

