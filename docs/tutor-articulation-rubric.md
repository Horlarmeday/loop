# Tutor Articulation Grading Rubric Decision

> Resolves the open question in [`docs/adr/0004-tutor-articulation-first.md`](adr/0004-tutor-articulation-first.md) and Issue #22.

## Decision

Use a **dedicated 3-tier categorical rubric** (`STRONG` | `SHAKY` | `GAP`) for single-concept interactive articulation grading rather than reusing the Evaluator's 4×(1–10) + `overall` multi-concept report rubric.

## Rationale

### 1. Unit mismatch between Evaluator and Tutor
- The **Evaluator** (`src/lib/evaluator/prompt.ts`) reads a complete 15–30 minute multi-turn interview transcript across a topic's concept catalog and emits four 1–10 dimension scores, `overall`, strengths/gaps bound to `conceptId`s, and a model answer.
- The **Tutor** grades a **single user turn** (~90-second spoken-style explanation of one named concept) on the interactive hot path, deciding immediately whether to affirm and advance (`STRONG`), critique and offer one refinement attempt (`SHAKY`), or fall back to explaining (`GAP`).
- Forcing a 4×(1–10) report pass on one short single-concept message wastes input/output tokens and latency without producing a concept-level transcript evaluation.

### 2. Variance and latency on the interactive hot path
- Articulation grading runs on `getModel('grader')` (`gemini/gemini-3.8-flash` in `src/lib/model/routing.ts`) at `temperature: 0` with strict JSON Schema + Zod validation and 1 retry.
- On a single short explanation, 1–10 cardinal numbers have thin evidence per integer point and higher boundary jitter. A 3-way routing verdict (`STRONG`, `SHAKY`, `GAP`) paired with three concrete critique lists (`missed`, `seniorWouldName`, `whatToCut`) directly drives the Tutor state machine with low output token overhead.
- Because `grader` is isolated behind `getModel('grader')`, upgrading or swapping the grader (e.g., `GRADER_MODEL=anthropic/claude-sonnet-5`) is a one-line routing or env change if future Tier-2 checks warrant it.

### 3. Cross-engine calibration against the Senior Bar
Although the output shape is dedicated, the qualitative bar for each tier is anchored directly to the Evaluator's senior bar (`src/lib/evaluator/prompt.ts`):
- **`STRONG`:** Accurate core mechanics (`RUBRIC_CORRECTNESS` ≥ 6), unprompted tradeoffs (`RUBRIC_TRADEOFFS` ≥ 6), and concise ~90s top-down structure (`RUBRIC_COMMUNICATION` ≥ 7) — aligns with Evaluator senior-bar (`7+`).
- **`SHAKY`:** Fundamentally knows the concept (`RUBRIC_CORRECTNESS` ≥ 5), but delivery is muddled, misses key tradeoffs a senior would name unprompted, or rambles instead of landing a crisp 90-second framing. Triggers one `CRITIQUE_AND_REFINE` pass before moving on.
- **`GAP`:** Material technical misconception, inverted mental model, or inability to explain core mechanics (`RUBRIC_CORRECTNESS` < 5). Triggers immediate fallback to `EXPLAIN` mode (`FALLBACK_TO_EXPLAIN`) with a check-in quiz.

### 4. Proficiency delta calibration
Articulation outcomes update `UserConceptProficiency` via proportional deltas (`src/lib/proficiency/scoring.ts`):
- `ARTICULATION_STRONG`: `k = 0.05` (positive) — matches `QUIZ_CORRECT` (`0.05`), keeping interactive drills softer than full interview evidence (`INTERVIEW_STRENGTH: 0.20`) so daily drills cannot inflate readiness without interview verification.
- `ARTICULATION_SHAKY`: `k = 0.05` (negative) — applied only if the user fails to recover after the single refinement prompt.
- `ARTICULATION_GAP`: `k = 0.10` (negative) — applied immediately upon falling back to `EXPLAIN` mode, so even if the user subsequently passes the re-explained check-in quiz (`+0.05`), their net proficiency cannot end higher than before the gap was revealed.
- Per [`docs/adr/0001-hybrid-curriculum.md`](adr/0001-hybrid-curriculum.md), all deltas are halved when derived from an unapproved `Question`.

## Honest Stability Caveat (`ADR-0003` / `ADR-0011`)

Running the grader at `temperature: 0` with an anchored 3-tier rubric reduces jitter, **but judgement stability is not proven until tested empirically**. A dedicated Tier-2 articulation grading quality gate (e.g., golden single-concept articulations × 5 runs at `temperature: 0`, asserting zero `STRONG`↔`GAP` flips and ≥ 4/5 verdict agreement) is explicitly out of scope for Issue #22 and tracked as a follow-up slice alongside Issue #21's Evaluator gate.
