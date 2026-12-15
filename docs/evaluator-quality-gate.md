# Tier-2 Evaluator Quality Gate

Loop's test suite is split into two tiers per [[adr-0011]]:

- **Tier 1 (Correctness):** Fast, deterministic, zero LLM calls (`pnpm test`). Verifies graph validity, proficiency math, interview machine, schema constraints, and the gate engine itself via mocked models.
- **Tier 2 (Quality Gate):** Slow, model-dependent, deliberate (`pnpm eval:gate`). Verifies that the production evaluator prompt and routed model maintain score stability, ranking, banding, and concept-id integrity across real transcripts.

## What the Tier-2 Gate Asserts

1. **Score Variance (`max - min <= 1` at `temperature: 0`):**
   Every golden transcript is evaluated 5 times sequentially at `temperature: 0`. All 4 dimensions (`correctness`, `depth`, `tradeoffs`, `communication`) and `overall` must have a spread (`max - min`) of at most `1` ([[adr-0003]]). Validation/schema retries happen only for malformed JSON or invalid concept IDs — variance or banding failures are never retried.
2. **Quality Banding:**
   Every run's `overall` score must fall within its fixture's expected band:
   - `weak`: `1–4`
   - `mediocre`: `4–6`
   - `strong`: `7–10`
3. **Per-Topic Ranking:**
   Within each topic, mean `overall` scores must obey strict ordering `mean(strong) > mean(mediocre) > mean(weak)` with a minimum gap of `1.5` between adjacent tiers, and mean dimension averages must also satisfy `strong > mediocre > weak`.
4. **Concept-ID Integrity & Signal:**
   Zero hallucinated `conceptId` values dropped across runs, and majority (`> runs / 2`) concept-signal detection for `strong` strengths and `weak` gaps.
5. **Concrete Rubric Anchors:**
   `checkCurrentRubricAnchors()` enforces individual per-score behavioral anchors across the `4–8` clustering zone (`4`, `5`, `6`, `7`, `8` anchored separately, plus `1–2`/`3` and `9–10`) and an explicit calibration rule tying `overall` to the 4 dimension scores.

## Triggers (Not on Every Push)

- **PR Trigger (`.github/workflows/tier2-evaluator-gate.yml`):** Runs on `pull_request` only when files change under:
  - `src/lib/evaluator/**`
  - `src/lib/model/routing.ts`
  - `src/lib/model/index.ts`
  - `src/lib/model/providers/**`
  - `scripts/run-evaluator-gate.ts`
  - `.github/workflows/tier2-evaluator-gate.yml`
- **Manual CI Trigger:** `workflow_dispatch` with optional `topic` and `model` inputs.
- **Local CLI:**
  ```bash
  pnpm eval:gate:dry                  # Validates fixtures, rubric anchors, and prints cost table (no DB, no API calls)
  pnpm eval:gate                       # Full 6-topic run (90 calls)
  pnpm eval:gate --topic system-design # Single-topic run (15 calls)
  pnpm eval:gate --model anthropic/claude-sonnet-5
  pnpm eval:gate --model claude-cli/opus --topic system-design
  pnpm eval:gate --model gemini-cli/default --topic system-design
  ```

### Running with Local CLI Subscriptions (`claude-cli` / `gemini-cli`)

If you prefer not to pay for API keys, Loop's `LanguageModel` seam supports the official logged-in `claude` and `gemini` CLIs locally at **\$0 incremental API cost**:

- **Claude subscription (`claude-cli`):** Ensure you are signed in via `claude` in your terminal, then run:
  ```bash
  pnpm eval:gate --model claude-cli/opus --topic system-design
  ```
- **Google AI Pro / Google Account (`gemini-cli`):** Sign in once via `gemini` in an interactive terminal using **Login with Google** (`GOOGLE_GENAI_USE_GCA`), then run:
  ```bash
  pnpm eval:gate --model gemini-cli/default --topic system-design
  ```
- **Local app (`pnpm dev`):** Set `LOOP_DEFAULT_MODEL="gemini-cli/default"` (or per-role `EVALUATOR_MODEL="claude-cli/opus"`, `INTERVIEWER_MODEL="gemini-cli/default"`, etc.) in `.env`.

**Caveats for CLI providers:**
1. Neither `claude` CLI nor `gemini` CLI exposes a `--temperature` flag, so CLI gate runs execute at the CLI's default temperature rather than strict `temperature: 0`.
2. CLI adapters spawn local binaries and cannot run on Vercel deployments; keep HTTP API providers (`gemini`, `anthropic`) for cloud hosting and Gemini Live voice mode.

> **Path-trigger caveat ([[adr-0011]]):** Path-based CI triggers are inherently fragile — any prompt or curriculum change outside `src/lib/evaluator/**` bypasses the automatic PR trigger unless invoked manually.

## Cost per Run

The current authored curriculum covers **6 topics** × **3 golden transcripts** (`strong`, `mediocre`, `weak`) × **5 runs** = **90 evaluator calls** per full suite (**15 calls** per single topic). Note that [[adr-0011]]'s earlier `60` calls / `~$15` estimate assumed 4 topics.

Estimated token volume and USD cost (computed via `DATABASE_URL="" pnpm eval:gate:dry` against the anchored `src/lib/evaluator/prompt.ts` and `src/lib/model/pricing.ts`, assuming ~450 output tokens per report):

### Full Suite (6 topics, 18 transcripts, 90 calls)

| Evaluator Model | Est. Input Tokens | Est. Output Tokens | Uncached Upper Bound | Prompt-Cached Estimate |
|---|---:|---:|---:|---:|
| `anthropic/claude-opus-5` | ~255,850 | ~40,500 | **\$6.88** | **\$4.19** |
| `anthropic/claude-sonnet-5` | ~255,850 | ~40,500 | **\$2.75** | **\$1.68** |
| `gemini/gemini-3.8-flash` | ~255,850 | ~40,500 | **\$0.06** | **\$0.04** |

### Single Topic (`system-design`, 3 transcripts, 15 calls)

| Evaluator Model | Est. Input Tokens | Est. Output Tokens | Uncached Upper Bound | Prompt-Cached Estimate |
|---|---:|---:|---:|---:|
| `anthropic/claude-opus-5` | ~43,900 | ~6,750 | **\$1.16** | **\$0.70** |
| `anthropic/claude-sonnet-5` | ~43,900 | ~6,750 | **\$0.47** | **\$0.28** |
| `gemini/gemini-3.8-flash` | ~43,900 | ~6,750 | **\$0.01** | **\$0.007** |

_Prompt-cached estimates model one full-rate system-prefix call per topic followed by discounted cache-read rates (`0.1x` for Anthropic, `0.25x` for Gemini) on subsequent calls sharing that topic's cache-stable prefix._

## Calibration Status & The Honest Limit

- **Full 6-topic live verification (`claude-cli/opus`, 90 calls, `$0.0000` API cost):** All 6 authored topics (18 golden transcripts × 5 runs = 90 calls) passed every Tier-2 check against the anchored [`src/lib/evaluator/prompt.ts`](file:///Users/mahmudaj/Desktop/Projects/Personal/loop/src/lib/evaluator/prompt.ts) (`MAX_VARIANCE_SPREAD = 1`, zero hallucinated concept IDs dropped, concept signals matched, strict ranking margins `>= 1.5`):

| Topic | Strong Mean | Mediocre Mean | Weak Mean | Margins | Max Overall Spread | Tokens (In / Out) | Result |
|---|---:|---:|---:|---|---:|---:|---|
| `system-design` | 8.0 | 4.2 | 1.4 | 3.8, 2.8 | 1 | 108,245 / 35,211 | **PASS** |
| `frontend-internals` | 7.4 | 4.0 | 1.0 | 3.4, 3.0 | 1 | 107,295 / 35,806 | **PASS** |
| `postgres` | 7.0 | 4.0 | 1.0 | 3.0, 3.0 | 0 | 108,900 / 35,943 | **PASS** |
| `behavioral` | 7.4 | 4.0 | 1.6 | 3.4, 2.4 | 1 | 105,840 / 28,224 | **PASS** |
| `backend-rest-apis` | 8.0 | 4.6 | 1.0 | 3.4, 3.6 | 1 | 107,945 / 32,873 | **PASS** |
| `nodejs` | 7.0 | 4.0 | 1.0 | 3.0, 3.0 | 0 | 109,190 / 38,868 | **PASS** |
| **Total (90 calls)** | — | — | — | — | **<= 1** | **647,415 / 206,925** | **PASS (`$0.0000`)** |

- **Earlier baseline probe (`gemini/gemini-3.8-flash`):** Before adding `claude-cli`, a partial baseline probe on the unmodified rubric completed `system-design-strong` (`overall=[9,9,9,9,9]`) and 1 run of `system-design-mediocre` (`overall=5`) before hitting Google's 20/day free-tier `HTTP 429` limit.
- **The honest limit ([[adr-0011]]):** A green Tier-2 gate verifies scoring **consistency, banding, and relative ranking**, not coaching truth. Whether Loop actually improves real interview performance has one real test — recorded real interview outcomes (`#19`) — which starts at `n=0`.
