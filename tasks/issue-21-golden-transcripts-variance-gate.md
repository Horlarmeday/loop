# Issue #21 — Golden transcripts + evaluator variance gate

Branch: `21-golden-transcripts-variance-gate`
Brief: GitHub Issue #21 · decisions: `docs/adr/0003-evaluator-trust.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0011-two-tier-testing.md`

## Decisions taken up front

- **DB-free evaluator extraction (`src/lib/evaluator/evaluate-transcript.ts`):** `src/lib/db/index.ts` throws immediately on import when `DATABASE_URL` is unset. Extracting `evaluateTranscript` into its own DB-free module lets the Tier-2 harness execute the exact production prompt, `temperature: 0` call, dynamic `z.enum` schema, 1-retry loop, and sanitizer without requiring Postgres.
- **18 golden transcripts across 6 authored topics:** 3 transcripts per topic (`strong`, `mediocre`, `weak`) authored with neutral interviewer probing and clear quality separation across `system-design`, `frontend-internals`, `postgres`, `behavioral`, `backend-rest-apis`, and `nodejs`.
- **Strict variance & ranking thresholds:**
  - `MAX_VARIANCE_SPREAD = 1` (`max - min <= 1` across 5 runs at `temperature: 0` for all 4 dimensions and `overall`).
  - Bands: `weak: [1, 4]`, `mediocre: [4, 6]`, `strong: [7, 10]`.
  - Strict ranking per topic: `mean(strong) > mean(mediocre) > mean(weak)` with `MIN_RANKING_GAP = 1.5` between adjacent tiers, plus zero hallucinated concept IDs dropped and expected concept signal presence.
- **Transient transport resilience without masking variance:** `runGoldenGate` retries only transient `ModelUnavailableError` (`500`/`502`/`503`/`529` or short `429` with `retryAfterSeconds <= 60`) with bounded backoff. Validation, response, and variance/banding failures are never retried.
- **Baseline-first HITL calibration:** Run a live baseline probe against the unmodified `src/lib/evaluator/prompt.ts` first, record the observed scores and variance, then upgrade `prompt.ts` with concrete behavioral anchors targeting the 4–8 clustering band.
- **Path-scoped Tier-2 CI trigger (`.github/workflows/tier2-evaluator-gate.yml`):** Runs on `pull_request` changes under `src/lib/evaluator/**`, model routing/providers, or the gate script, plus manual `workflow_dispatch` — explicitly not on every push.

## Tasks

- [x] 1. Create branch `21-golden-transcripts-variance-gate` and task log (`tasks/issue-21-golden-transcripts-variance-gate.md`).
- [x] 2. Extract DB-free `evaluateTranscript` (`src/lib/evaluator/evaluate-transcript.ts`), refactor `evaluateSession` (`src/lib/evaluator/evaluator.ts`), add Sonnet 5 pricing (`src/lib/model/pricing.ts`), and add Tier-1 unit tests (`src/lib/evaluator/evaluate-transcript.test.ts`).
- [x] 3. Author 18 golden transcript fixtures across all 6 topics (`src/lib/evaluator/golden/types.ts`, `bands.ts`, `fixtures/*.ts`).
- [x] 4. Build Tier-2 gate engine (`src/lib/evaluator/golden/anchors.ts`, `cost.ts`, `gate.ts`, `index.ts`) and Tier-1 unit tests (`fixtures.test.ts`, `gate.test.ts`).
- [x] 5. Create CLI runner (`scripts/run-evaluator-gate.ts`), add `eval:gate` / `eval:gate:dry` scripts to `package.json`, and add `.github/workflows/tier2-evaluator-gate.yml`.
- [x] 6. Run live baseline probe against unmodified `src/lib/evaluator/prompt.ts`, upgrade `prompt.ts` with concrete per-score behavioral anchors across 4–8 plus `overall` calibration rule, lock anchor enforcement into `prompt.test.ts`, and verify post-anchor gate live on `system-design` via `claude-cli/opus` (`EXIT_CODE=0`).
- [x] 7. Document cost per full run and honest ADR-0011 limit in `docs/evaluator-quality-gate.md`, update Review section, and run full verification suite.
- [x] 8. Add login-based CLI adapters (`claude-cli`, `gemini-cli`), role-level env routing overrides (`EVALUATOR_MODEL`, `INTERVIEWER_MODEL`, `LOOP_DEFAULT_MODEL`, etc.), `$0` subscription CLI pricing, Tier-1 contract tests (`claude-cli.test.ts`, `gemini-cli.test.ts`), and `env.example` / docs updates.
- [x] 9. Add Hybrid ElevenLabs Voice provider (`VOICE_PROVIDER=elevenlabs`) with server-side TTS proxy (`/api/sessions/[id]/voice/tts`), automatic browser `speechSynthesis` fallback, `AutoVoiceSession` delegation, and Tier-1 tests.

## Review

### 1. Architectural Decisions & Implementation Details

- **DB-free evaluator seam (`src/lib/evaluator/evaluate-transcript.ts`):**
  - Runs `getModel('evaluator')` (or `modelOverride`) at `temperature: 0`, binds dynamic `z.enum(conceptIds)`, executes Attempt 1 + 1-retry validation feedback + Attempt 2 `sanitizeReport` drop-and-log, and calculates USD cost without importing `@/lib/db`.
  - `evaluateSession` (`src/lib/evaluator/evaluator.ts`) delegates the model/retry/sanitize loop to `evaluateTranscript` and catches `EvaluatorValidationError` to preserve the exact Prisma `ReportJob` failure persistence and `Session` token/cost billing behavior.
- **Login-based CLI adapters (`src/lib/model/providers/cli-utils.ts`, `claude-cli.ts`, `gemini-cli.ts`):**
  - Added `claude-cli` and `gemini-cli` behind `LanguageModel` so users without API billing can run local interviews, evaluation, seeding, and `pnpm eval:gate` via their Claude or Google AI Pro CLI login at `$0` incremental API cost (`SUBSCRIPTION_CLI_PROVIDERS` in `src/lib/model/pricing.ts`).
  - Both adapters spawn in `os.tmpdir()` (`shell: false`) and strip `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` / `GOOGLE_API_KEY` so CLI binaries authenticate via subscription OAuth rather than loading `.env` keys (with `GOOGLE_GENAI_USE_GCA=true` for `gemini-cli`).
  - Extended `getModel(role)` in `src/lib/model/index.ts` to honor `<ROLE>_MODEL` and `LOOP_DEFAULT_MODEL` env overrides when using the default `routingTable`.
  - Caveats: CLIs do not expose `--temperature 0`, do not support cloud/Vercel deployment, and Gemini Live voice mode still requires `GEMINI_API_KEY`.
- **Hybrid ElevenLabs Voice (`VOICE_PROVIDER=elevenlabs`):**
  - Added [`ElevenLabsVoiceSession`](file:///Users/mahmudaj/Desktop/Projects/Personal/loop/src/lib/voice/providers/elevenlabs.ts) and [`POST /api/sessions/[id]/voice/tts`](file:///Users/mahmudaj/Desktop/Projects/Personal/loop/src/app/api/sessions/[id]/voice/tts/route.ts) so voice sessions can pair browser `SpeechRecognition` + Loop's server-side `/api/sessions/[id]/messages` interviewer turn (supporting `claude-cli`, `gemini-cli`, or API keys) + ElevenLabs `eleven_flash_v2_5` TTS (never exposing `ELEVENLABS_API_KEY` to the browser), with automatic fallback to `window.speechSynthesis` on `429` / `503` or unconfigured keys.
  - Added `AutoVoiceSession` delegation in `src/lib/voice/index.ts` and wired `LiveRoom` / `useVoiceRoom` to skip duplicate turn persistence when `turn_complete.persisted` is `true`.
- **Golden transcripts (`src/lib/evaluator/golden/fixtures/`):**
  - 18 multi-turn (`4–6` messages) Interviewer/Candidate transcripts across all 6 topics (`system-design`, `frontend-internals`, `postgres`, `behavioral`, `backend-rest-apis`, `nodejs`), strictly alternating speaker roles with neutral interviewer probing (no hints, no praise) and topic-scoped `expectedStrengthConceptIds` / `expectedGapConceptIds`.
- **Gate engine (`src/lib/evaluator/golden/gate.ts`, `anchors.ts`, `cost.ts`):**
  - Enforces `MAX_VARIANCE_SPREAD = 1` (`max - min <= 1`) across 5 runs at `temperature: 0` on all 4 dimensions and `overall`, band checks (`weak: [1,4]`, `mediocre: [4,6]`, `strong: [7,10]`), strict per-topic ranking (`strong > mediocre > weak` with `>= 1.5` margin), zero dropped hallucinated IDs, and majority concept-signal detection.
  - Added bounded transient `ModelUnavailableError` retry (`500`/`502`/`503`/`529` or short `429` `retryAfterSeconds <= 60`) in `runGoldenGate` after `gemini/gemini-3.8-flash` returned intermittent `HTTP 503`s every 3–6 calls; validation and variance failures are never retried.
  - Added `anthropic/claude-sonnet-5` pricing (`$6 / $30` per 1M tokens) in `src/lib/model/pricing.ts` so `EVALUATOR_MODEL=anthropic/claude-sonnet-5` and dry-run comparisons work cleanly.
- **CLI & CI workflow (`scripts/run-evaluator-gate.ts`, `.github/workflows/tier2-evaluator-gate.yml`):**
  - Uses relative imports so `jiti` executes cleanly without `DATABASE_URL` (`DATABASE_URL="" pnpm eval:gate:dry`).
  - GitHub Actions runs strictly on `pull_request` path changes under `src/lib/evaluator/**`, model routing/providers, or the gate script, plus `workflow_dispatch` — never on every push.

### 2. Live Baseline vs Post-Anchor Gate Observations

- **Partial baseline run on unmodified `src/lib/evaluator/prompt.ts` (`gemini/gemini-3.8-flash`, `--topic system-design`):**
  - Transient `HTTP 503` retry recovered 3 separate `503` errors during `system-design-strong` runs 2, 4, and 5.
  - `system-design-strong` (5/5 runs): `overall=[9,9,9,9,9]`, `correctness=[10,10,10,10,10]`, `depth=[10,9,9,9,9]`, `tradeoffs=[9,9,9,9,9]`, `communication=[10,10,10,10,10]`.
  - `system-design-mediocre` (run 1): `overall=5`, `dims=(6,4,4,5)`. Run 7 hit Google free-tier `20 req/day` `HTTP 429`.
- **Rubric anchor upgrade (`src/lib/evaluator/prompt.ts`):**
  - Replaced coarse `1-3` / `4-6` / `7-8` / `9-10` range bullets with individual observable criteria for `1-2`, `3`, `4`, `5`, `6`, `7`, `8`, `9-10` across all 4 dimensions and `overall`, including explicit quantification thresholds for Tradeoffs (`6` = unprompted qualitative vs `7` = unprompted + quantified on at least one side) and an explicit `overall` calibration rule tied to the 4 dimension scores.
  - Locked `checkCurrentRubricAnchors()` into `src/lib/evaluator/prompt.test.ts` so coarse unanchored regressions fail Tier-1 CI.
- **Full 6-topic post-anchor live verification on `claude-cli/opus` (90 calls, `$0.0000` incremental API cost):**
  - All 6 topics (`18` golden transcripts × `5` runs = `90` calls) passed every check (`MAX_VARIANCE_SPREAD <= 1` on every dimension and `overall`, all bands matched, zero hallucinated concept IDs dropped, concept signals matched, and strict ranking margins `>= 1.5`):
    - `system-design`: `strong=8.0 > mediocre=4.2 > weak=1.4` (margins `3.8`, `2.8`; `108,245` in / `35,211` out) — **PASS**
    - `frontend-internals`: `strong=7.4 > mediocre=4.0 > weak=1.0` (margins `3.4`, `3.0`; `107,295` in / `35,806` out) — **PASS**
    - `postgres`: `strong=7.0 > mediocre=4.0 > weak=1.0` (margins `3.0`, `3.0`; `108,900` in / `35,943` out) — **PASS**
    - `behavioral`: `strong=7.4 > mediocre=4.0 > weak=1.6` (margins `3.4`, `2.4`; `105,840` in / `28,224` out) — **PASS**
    - `backend-rest-apis`: `strong=8.0 > mediocre=4.6 > weak=1.0` (margins `3.4`, `3.6`; `107,945` in / `32,873` out) — **PASS**
    - `nodejs`: `strong=7.0 > mediocre=4.0 > weak=1.0` (margins `3.0`, `3.0`; `109,190` in / `38,868` out) — **PASS**
  - Combined live totals: **90/90 calls passed**, `647,415` input / `206,925` output tokens, **`$0.0000` API cost**.

### 3. Cost Estimates (`DATABASE_URL="" pnpm eval:gate:dry`)

- **Full suite (6 topics × 3 transcripts × 5 runs = 90 calls, ~255,850 input / ~40,500 output tokens):**
  - `anthropic/claude-opus-5`: `$6.8753` uncached / `$4.1930` prompt-cached estimate
  - `anthropic/claude-sonnet-5`: `$2.7501` uncached / `$1.6772` prompt-cached estimate
  - `gemini/gemini-3.8-flash`: `$0.0627` uncached / `$0.0403` prompt-cached estimate
  - `claude-cli/*` / `gemini-cli/*`: `$0.0000` incremental API cost (subscription login)
- **Single topic (`system-design`, 15 calls, ~43,900 input / ~6,750 output tokens):**
  - `anthropic/claude-opus-5`: `$1.1647` uncached / `$0.7025` prompt-cached estimate
  - `anthropic/claude-sonnet-5`: `$0.4659` uncached / `$0.2810` prompt-cached estimate
  - `gemini/gemini-3.8-flash`: `$0.0106` uncached / `$0.0068` prompt-cached estimate

### 4. Verification & Next Steps

- **Tier-1 suite (`pnpm test`):** **91 test files / 842 tests passing** with zero model calls (covering golden gate engine, fixtures, rubric anchor enforcement, DB-free `evaluateTranscript`, `claude-cli` / `gemini-cli` adapters, env routing overrides, `$0` pricing, `ElevenLabsVoiceSession`, and `/api/sessions/[id]/voice/tts`).
- **DB-free dry-run (`DATABASE_URL="" pnpm eval:gate:dry`):** Exited `0`, `Rubric anchors: PASS`, 18 fixtures / 90 calls validated.
- **Static & build checks:** `pnpm lint` (0 errors, 0 warnings), `npx tsc --noEmit`, Prettier on all changed/added files, and `pnpm build` all green.
- **Optional follow-up:** Run `gemini` once interactively to sign in with Google AI Pro if you want to exercise `pnpm eval:gate --model gemini-cli/default`, or configure `ANTHROPIC_API_KEY` in GitHub Actions secrets for CI runs.
