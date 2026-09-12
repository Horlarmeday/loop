# 3. Trusting the evaluator: constrained ids, a variance gate, and ground truth

Date: 2026-09-12

## Status

Accepted

## Context

The entire proficiency model ([[adr-0002]]) is downstream of one LLM call: the
evaluator reads an interview transcript and emits `{conceptId, severity}` gaps
and strengths. Those writes drive the dashboard, the lesson planner and the
review queue.

§6.4 of `docs/loop-implementation-plan.md` treats this as solved — a prompt plus
a zod schema — and §10's only evaluator failure mode is "returns invalid JSON".
Invalid JSON is the benign failure: it is loud, and a retry fixes it. The
dangerous failure is **confidently valid JSON that is wrong**, against which the
plan has no defence.

Three concrete instances:

1. **Concept-id hallucination.** The schema declares `conceptId: z.string()` with
   a comment reading "MUST be a real Concept id". A comment is not a constraint.
   The model will emit `"caching-strategies"` where the graph says
   `"cache-invalidation"`; zod passes it, and the write either creates a
   proficiency row for a nonexistent concept or trips a foreign key inside a
   background job.

2. **Score instability.** §11 proposes to "track dimension variance across runs"
   but sets no threshold and no action. If one transcript scores `depth` 6 then
   8, the dashboard trend is rendering model noise as progress — fatal for a
   product whose claim is "you are getting better".

3. **No ground truth.** The author is the domain expert and the only user, and
   will routinely read a report and judge it wrong. Nothing captures that
   judgement, so it evaporates.

Underneath all three: §11 tests that the code runs (SM-2 math, state transitions,
schema validation, e2e happy paths) and never tests whether the coaching is any
good. The product claims better preparation; the suite claims the buttons work.

## Decision

**1. Constrain concept ids at the schema level.** `conceptId` becomes
`z.enum(conceptIds)`, built dynamically from the concepts in scope for that
session rather than declared statically. Any gap or strength that still fails to
match a real concept is dropped and logged rather than written.

**2. Score variance is a CI gate, not a tracked metric.** The same transcript,
evaluated 5 times at temperature 0, must produce dimension scores within **±1**.
Rationale: real scores cluster in the 4-8 band, so ±1 already consumes ~20% of
the usable range; anything looser and the trend line is noise. Temperature 0
because what is being measured is judgement stability — instability at 0 means
the rubric is underspecified, and averaging cannot repair that.

The expected first failure is the §6.4 prompt itself, which asks for a bare 1-10
per dimension with no anchors. The remedy is concrete rubric anchors
(e.g. "7 = names a tradeoff unprompted and quantifies one side"), never a looser
threshold or a retry.

**3. Capture report feedback in Phase 1.** Each Report gets a thumbs up/down plus
an optional note, persisted. This is the only available ground truth; after ~20
interviews it is a real eval set.

**4. Golden transcripts gate prompt changes.** Three transcripts per topic at
known quality — strong, mediocre, weak — with assertions that the evaluator ranks
them correctly and scores them in the right bands. §0.5's probe script is
extended from checking schema-validity to checking correctness of judgement.

## Consequences

**Positive**

- An entire class of silent corruption (hallucinated ids) becomes structurally
  impossible rather than prompt-dependent.
- Prompt edits acquire a regression gate, so tuning the tutor cannot silently
  degrade scoring.
- Dashboard trends become defensible: movement exceeds measured noise.
- The accumulated feedback set and variance numbers are the most substantive
  material available for the portfolio write-up (§4.4).

**Negative**

- Dynamic `z.enum` construction couples the evaluator call to session scope; the
  in-scope concept list must be threaded through to the job.
- The variance gate is expected to fail initially and will block until the rubric
  is anchored — real work, front-loaded.
- Golden transcripts cost roughly a day to author and need maintenance as the
  curriculum grows.
- CI now spends 5 evaluator calls per gated transcript, which is slow and costs
  tokens on every run.
