# 6. Readiness is a falsifiable verdict, not a dashboard average

Date: 2026-09-12

## Status

Accepted

## Context

Loop's purpose is preventing a bad real interview, yet nothing in
`docs/loop-implementation-plan.md` ever tells the user they are not ready.

Every mechanism softens. The evaluator is instructed to be "brutally honest"
(§6.4), but the tutor moves on after one failed re-quiz rather than pressing
(§6.2), the interviewer deliberately signals nothing (§6.3), and the report
arrives asynchronously after the session has ended (§6.4). What reaches the user
is §7's "readiness score per topic (proficiency avg)" — a number that is
comfortable to look at and easy to feel fine about.

The user has confirmed they want Loop capable of saying "you are not ready", and
that they would believe it. Intent alone is not a mechanism: a self-built tool
that delivers uncomfortable verdicts is exactly the kind that quietly gets
softened, and an LLM's unsupported opinion that the user would fail is worth
little.

## Decision

Loop issues an explicit **Readiness Verdict** per topic — a pass/no-pass call
against a named bar (e.g. "senior system design loop at a big tech company") with
the specific reason attached — rather than only a percentage.

Two properties make the verdict credible, and both are part of the decision:

**Calibrated.** The verdict is scored against a rubric derived from actual senior
interview bars, not from the model's unanchored judgement. This reuses the
concrete-anchor work [[adr-0003]] already requires for dimension scores.

**Falsifiable.** When the user sits a real interview, the outcome is recorded
against Loop's standing prediction. A verdict that is never checked is a vibe; a
verdict with a hit rate is a claim. This also produces the most substantive
material available for the portfolio write-up (§4.4).

**Verdicts show while uncalibrated, but say so.** With no interviews scheduled,
the falsification loop has no data for months, and an uncalibrated verdict is an
unanchored model opinion in a confident wrapper. Verdicts are therefore shown
from day one, labelled uncalibrated and displaying the sample size ("based on 0
real outcomes"), and biased toward "not ready" while n is small. The asymmetry
justifies the bias: a false "not ready" costs some extra preparation, a false
"ready" costs the interview.

## Consequences

**Positive**

- The product makes a real, checkable claim rather than displaying a
  self-soothing average.
- Prediction accuracy becomes a measurable property of Loop over time.
- Forces the rubric to name an external standard, which sharpens the evaluator.

**Negative**

- Real-interview outcomes are sparse and slow, so calibration data accumulates
  over months; early verdicts are effectively uncalibrated.
- A confident wrong verdict is worse than no verdict — a false "ready" is
  actively harmful, and the asymmetry argues for erring toward "not ready".
- Requires UI and a data model for recording real-world interview outcomes, which
  appear nowhere in the current plan.
