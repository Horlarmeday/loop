# Issue #16 — System-owned difficulty + practice mode

Branch: `16-system-owned-difficulty`  
Brief: GitHub Issue #16 · decisions: `docs/adr/0002-proficiency-model.md`, `docs/adr/0006-readiness-verdict.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0012-stopping-condition.md`, `docs/adr/0013-design-first-open-design.md`

---

## 0. Context & Architectural Principles

- **The system owns difficulty ([[adr-0009]]):** The user selects topic, length, and style. Difficulty is derived from proficiency in the concepts the interview draws on. The setup screen must never offer a difficulty dial or allow the user to choose an easy session to farm readiness.
- **Style is a flavour preference, not difficulty ([[adr-0009]]):** `startup`, `big tech`, and `tough` ("challenges every claim") remain user-selectable. `tough` sits alongside the system's difficulty choice rather than overriding it.
- **Practice mode preserves daily use without corrupting the verdict ([[adr-0009]], [[adr-0012]]):** The user may opt into practice mode. A practice session runs below system difficulty, updates concept proficiency, but is strictly excluded from the Readiness Verdict and trend line calculations.
- **Pure derivation function ([[adr-0011]]):** Difficulty derivation over in-scope concepts must be a pure, unit-tested function with zero I/O and zero database imports, enabling Tier-1 testing and isolated tuning.
- **Baseline exemption ([[adr-0002]], [[adr-0009]]):** Baseline onboarding interviews (#10) run at fixed difficulty (`DEFAULT_DIFFICULTY = 3`) and bypass derivation, as a measurement instrument does not adapt while measuring.
- **Parse-on-read integrity ([[adr-0009]]):** `SessionConfig` is parsed on read. Stored configurations must validate cleanly through the Zod schema with any new fields (`systemDifficulty`).

---

## 1. Decisions Taken Up Front (Confirmed)

- **D-1 — Calibrated pure difficulty derivation engine (`src/lib/proficiency/difficulty.ts`):**
  - Implement `deriveDifficulty` as a pure function:
    `deriveDifficulty(proficiencies: Array<{ score: number; assessed: boolean }>): number`.
  - If zero concepts are assessed: returns `DEFAULT_DIFFICULTY = 3`.
  - When assessed concepts exist: computes unweighted arithmetic mean $\bar{P}$ across assessed concepts (matching `calculateTopicReadiness` semantics) and maps to calibrated difficulty bands:
    - $\bar{P} < 30 \implies \text{Difficulty } 1$
    - $30 \le \bar{P} < 50 \implies \text{Difficulty } 2$
    - $50 \le \bar{P} < 70 \implies \text{Difficulty } 3$
    - $70 \le \bar{P} < 85 \implies \text{Difficulty } 4$
    - $\bar{P} \ge 85 \implies \text{Difficulty } 5$
- **D-2 — Practice difficulty step-down (`derivePracticeDifficulty`):**
  - Practice mode steps down by 1 level: $\max(1, D_{\text{system}} - 1)$.
  - If $D_{\text{system}} = 1$, practice difficulty remains 1 (clamped to schema floor).
- **D-3 — `SessionConfig` schema extension (`src/lib/session/types.ts`, `config.ts`):**
  - Add `systemDifficulty?: number` to `SessionConfig` interface.
  - `sessionConfigSchema` validates `systemDifficulty: z.number().int().min(1).max(5).optional()`.
  - `parseSessionConfig` preserves `systemDifficulty` if present, falling back to `difficulty` if omitted on legacy rows.
  - In a standard session:
    - If `practice: false`: `difficulty = systemDifficulty`, `systemDifficulty = systemDifficulty`.
    - If `practice: true`: `difficulty = derivePracticeDifficulty(systemDifficulty)`, `systemDifficulty = systemDifficulty`.
  - In a baseline session: `difficulty = 3`, `systemDifficulty = 3`, `practice = false`.
- **D-4 — Service integration in session creation (`src/lib/interview/service.ts`, `src/lib/proficiency/service.ts`):**
  - Add `getDerivedDifficultyForTopic(userId: string, topicId: string, db?: DbClient)` in `src/lib/proficiency/service.ts` to fetch in-scope curriculum concepts and user proficiencies, then call `deriveDifficulty`.
  - In `createInterviewSession`:
    - If `input.baseline === true`: bypass derivation; difficulty locked to 3.
    - If standard session: query topic difficulty for `opts.userId` and `input.topic`, pass derived `systemDifficulty` to `createSessionConfig`.
- **D-5 — Setup UI preserves strict boundaries (`src/app/start-interview.tsx`):**
  - Setup screen offers only topic, length, style, and practice checkbox.
  - Setup screen never sends `difficulty` or `systemDifficulty` in `POST /api/sessions`.
  - Forbidden content tests assert no difficulty dials, numbers, or performance indicators are visible or inferable.
- **D-6 — Question selection & prompt interaction:**
  - Question selection remains based on unseen/approved status.
  - `config.difficulty` is passed to `assembleInterviewerPrompt` (`System Difficulty: ${config.difficulty} of 5`) to steer model persona and probing depth.
- **D-7 — Evaluator & Readiness Verdict separation:**
  - Evaluator continues to write report strengths and gaps into `UserConceptProficiency` for all sessions (including practice).
  - Dashboard and Readiness Verdict continue to exclude sessions where `practice === true` from measured trend lines and verdicts.

---

## 2. Tasks

- [x] 1. Pure difficulty derivation module (`src/lib/proficiency/difficulty.ts`, `src/lib/proficiency/index.ts`):
      - Define input types: `ConceptProficiencyInput`.
      - Implement `deriveDifficulty(proficiencies: Array<{ score: number; assessed: boolean }>)`:
        - Empty array or all unassessed -> returns 3.
        - Computes unweighted mean of assessed concepts.
        - Maps mean to integer range [1, 5] using calibrated bands (<30 -> 1, 30-49 -> 2, 50-69 -> 3, 70-84 -> 4, >=85 -> 5).
      - Implement `derivePracticeDifficulty(systemDifficulty: number)`:
        - Returns `Math.max(1, systemDifficulty - 1)`.
      - AC: Pure functions with 0 external side effects, deterministic, 100% testable in Tier 1. _(S)_
- [x] 2. Tier-1 unit tests for difficulty derivation (`src/lib/proficiency/difficulty.test.ts`):
      - Test unassessed concepts fallback to default difficulty (3).
      - Test boundary mappings for calibrated proficiency bands (29.9 -> 1, 30.0 -> 2, 49.9 -> 2, 50.0 -> 3, 69.9 -> 3, 70.0 -> 4, 84.9 -> 4, 85.0 -> 5).
      - Test mixed assessed/unassessed concepts.
      - Test practice difficulty derivation: stepped down below system difficulty, boundary clamp at 1 when system difficulty is 1. _(S)_
- [x] 3. Session config schema updates (`src/lib/session/types.ts`, `src/lib/session/config.ts`):
      - Add `systemDifficulty?: number` to `SessionConfig` interface.
      - Update `sessionConfigSchema` to validate `systemDifficulty: z.number().int().min(1).max(5).optional()`.
      - Update `createSessionConfig(input, options?: { systemDifficulty?: number })`:
        - If `options?.systemDifficulty` provided, compute `difficulty` using `derivePracticeDifficulty` if `input.practice === true`, otherwise `difficulty = options.systemDifficulty`. Record `systemDifficulty`.
        - Default gracefully if omitted (maintaining backwards compatibility with unit tests).
        - For baseline sessions: lock `difficulty: 3` and `systemDifficulty: 3`.
      - AC: Schema parses valid configs and rejects invalid values; older configs without `systemDifficulty` continue to parse without errors. _(S)_
- [x] 4. Tier-1 unit tests for session config updates (`src/lib/session/config.test.ts`):
      - Verify `createSessionConfig` with derived system difficulty for normal sessions.
      - Verify `createSessionConfig` with derived system difficulty for practice sessions (difficulty < systemDifficulty).
      - Verify baseline sessions enforce difficulty 3 and systemDifficulty 3 regardless of input.
      - Verify `parseSessionConfig` parses configs with and without `systemDifficulty`.
      - Verify user input with unexpected difficulty field is rejected by `.strict()` schema. _(S)_
- [x] 5. Proficiency service difficulty query (`src/lib/proficiency/service.ts`, `src/lib/proficiency/service.test.ts`):
      - Implement `getDerivedDifficultyForTopic(userId: string, topicId: string, db?: DbClient)`:
        - Query curriculum concepts for `topicId`.
        - Query `UserConceptProficiency` for `userId` across the concept IDs.
        - Return `{ systemDifficulty: number }`.
      - Tier-1 unit tests with mocked Prisma client. _(S)_
- [x] 6. Interview session creation integration (`src/lib/interview/service.ts`, `src/lib/interview/service.test.ts`):
      - Update `createInterviewSession`:
        - For non-baseline sessions: fetch derived difficulty for the user and topic, pass to `createSessionConfig(opts.input, { systemDifficulty })`.
        - Verify `Session` record stores `practice: config.practice` and config JSON carries `difficulty` and `systemDifficulty`.
      - Tier-1 unit tests in `service.test.ts`:
        - High-proficiency user gets higher derived difficulty (e.g. 4 or 5).
        - Low-proficiency user gets lower derived difficulty (e.g. 1 or 2).
        - Practice session runs below system difficulty.
        - Baseline session runs at fixed difficulty 3. _(M)_
- [x] 7. Doorway & Setup contract tests (`src/app/start-interview.test.tsx`, `src/app/api/sessions/route.test.ts`):
      - Verify `POST /api/sessions` rejects user-supplied `difficulty`.
      - Verify `POST /api/sessions` accepts `{ topic, style, length, practice }` and creates session with system-derived difficulty.
      - Verify Doorway UI renders no difficulty controls or hints. _(S)_
- [x] 8. End-to-end verification & review:
      - Run `pnpm test` (Tier-1 suite).
      - Run `pnpm lint`, `npx tsc --noEmit`, `pnpm build`.
      - Complete `## Review` section with implementation details and test evidence. _(S)_

---

## 3. Out of Scope

- A deliberate over-difficulty mode (stress-testing above the system's choice, counting toward the verdict) — deferred per Issue #16 brief.
- The Readiness Verdict calculation engine itself (next slice per Issue #16 brief).
- Dynamic difficulty adaptation *during* an active session (mid-interview difficulty shifts).
- Modifying question bank schema or filtering question selection by difficulty.

---

## 4. Review

### Architectural Decisions & Implementation Details

1. **Pure Difficulty Derivation Module (`src/lib/proficiency/difficulty.ts`):**
   - Implemented `deriveDifficulty` as a pure function with zero database imports or side effects.
   - Filters assessed concepts; if zero concepts are assessed (or concept list is empty), returns `DEFAULT_DIFFICULTY = 3`.
   - Computes unweighted arithmetic mean $\bar{P}$ across assessed concepts in topic scope, matching `calculateTopicReadiness` semantics.
   - Maps $\bar{P}$ to calibrated difficulty bands ($<30 \to 1$, $30\text{--}49 \to 2$, $50\text{--}69 \to 3$, $70\text{--}84 \to 4$, $\ge 85 \to 5$).
   - Implemented `derivePracticeDifficulty`: steps down by 1 level ($\max(1, D_{\text{system}} - 1)$), clamped to floor 1.

2. **Session Configuration Schema & Types (`src/lib/session/types.ts`, `src/lib/session/config.ts`):**
   - Extended `SessionConfig` with optional `systemDifficulty?: number`.
   - Updated `sessionConfigSchema` to validate `systemDifficulty: z.number().int().min(1).max(5).optional()`.
   - Backward-compatible: `parseSessionConfig` preserves `systemDifficulty` if present in stored JSON and does not fail on legacy rows lacking the property.
   - Updated `createSessionConfig(input, options?: { systemDifficulty?: number })`:
     - Normal session: sets `difficulty = sysDiff`, `systemDifficulty = sysDiff`.
     - Practice session: sets `difficulty = derivePracticeDifficulty(sysDiff)`, `systemDifficulty = sysDiff`.
     - Baseline session: locks `difficulty = 3`, `systemDifficulty = 3`, `practice = false`.
   - `sessionConfigInputSchema` remains `.strict()`, rejecting user-supplied `difficulty` or `systemDifficulty`.

3. **Proficiency Service Query (`src/lib/proficiency/service.ts`):**
   - Added `getDerivedDifficultyForTopic(userId, topicId, db)`: queries curriculum concepts for `topicId`, fetches user's `UserConceptProficiency` records, and calls `deriveDifficulty`.

4. **Interview Session Creation Integration (`src/lib/interview/service.ts`):**
   - In `createInterviewSession`: for non-baseline sessions, fetches derived system difficulty for the user and topic, passing it into `createSessionConfig`.
   - Enforces `System Difficulty: ${config.difficulty} of 5` in interviewer prompt assembly, tuning interviewer persona and probing expectations.

5. **Setup Flow & Doorway (`src/app/start-interview.tsx`, `src/app/api/sessions/route.ts`):**
   - Setup UI offers only topic, length, style, and practice checkbox; never difficulty.
   - `POST /api/sessions` rejects any request body containing `difficulty` or `systemDifficulty` with HTTP 400.

### Testing Evidence

| Check | Result |
| --- | --- |
| `pnpm test` | 61 test files passed, 667 tests passed (0 failures) |
| `pnpm lint` | Clean (0 errors, 0 warnings, SDK boundaries respected) |
| `npx tsc --noEmit` | Clean (0 type errors) |
| `pnpm build` | Production build succeeded with webpack compiler |
| `src/lib/proficiency/difficulty.test.ts` | 14 tests passed |
| `src/lib/session/config.test.ts` | 33 tests passed |
| `src/lib/proficiency/service.test.ts` | 16 tests passed |
| `src/lib/interview/service.test.ts` | 50 tests passed |
| `src/app/api/sessions/route.test.ts` | 41 tests passed |
| `src/app/start-interview.test.tsx` | 18 tests passed |
