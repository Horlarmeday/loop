# 4. Tutor branches on proficiency: articulate first, teach on demand

Date: 2026-09-12

## Status

Accepted

## Context

§6.2 of `docs/loop-implementation-plan.md` specifies the tutor as
`EXPLAIN → QUIZ → (correct → next | shaky → re-explain with analogy → re-quiz)`,
capped at 12 turns, under 120 words per message.

That is a design for teaching someone who does not know the material. The user is
a senior fullstack engineer who, for most of the §8 curriculum, already knows the
concept. What they lack is the ability to **articulate it under interview
pressure in ~90 seconds with tradeoffs named unprompted**. These are different
skills and the specified loop trains the wrong one.

The failure is silent rather than loud: the tutor explains cache invalidation,
the user already knows cache invalidation, answers the quiz correctly, and gains
proficiency. Nothing improved — a known thing was confirmed and recorded as
learning. §1 asserts the user "learns best interactively, not by reading long
material", yet the tutor's primary mode is delivering material in small pieces.

A secondary problem: as specified, tutor and interviewer are pedagogically
redundant. Both ask questions; one gives feedback immediately, the other defers
it. That is a thin justification for the two-engine architecture that §1 calls
the product's moat.

## Decision

The tutor branches on the user's existing proficiency in the concept rather than
always teaching:

- **Unassessed or low score** → EXPLAIN first, as originally specified.
- **Decent score** → ARTICULATE first: "explain this as you would to an
  interviewer", followed by a critique of the articulation — what was missed,
  what a senior would have named unprompted, what to cut. Falls back to
  explaining only if the answer reveals a genuine knowledge gap.

This reuses the proficiency machinery from [[adr-0002]] as the mode switch rather
than adding a user-facing "teach me / drill me" toggle, and it makes the tutor
more useful as scores rise rather than less.

It also separates the two engines properly: **the tutor coaches delivery with
immediate feedback; the interviewer tests delivery under realistic no-feedback
conditions.** Shared memory, distinct jobs.

## Consequences

**Positive**

- Training time is spent on the skill actually missing (articulation) rather than
  on re-confirming known material.
- The two-engine architecture gains a real pedagogical justification.
- No new mode-selection UI; the branch is driven by data already being collected.

**Negative**

- The tutor's quiz stops being a clean right/wrong signal. Grading an
  articulation is a mini-evaluator call, which means more tokens, more latency in
  the interactive path, and the same score-variance exposure documented in
  [[adr-0003]] — now on the hot path rather than in a background job.
- Proficiency deltas from articulation grading are softer and harder to justify
  than from a binary quiz outcome.
- The branch depends on `assessed` state being populated, deepening Phase 1's
  dependency on the baseline interview.

**Open**

- Whether articulation grading reuses the evaluator prompt/rubric or needs its
  own, and whether it can meet the same ±1 variance bar while running
  interactively.
