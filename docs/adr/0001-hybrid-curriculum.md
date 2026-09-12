# 1. Hybrid curriculum: authored graph, generated questions

Date: 2026-09-12

## Status

Accepted

## Context

Every Concept in the curriculum needs quiz questions, interview questions, and
model answers. The original plan (§8 of `docs/loop-implementation-plan.md`)
assumed all of this was hand-authored: ~40 concepts x 4-6 artifacts = 200+ pieces
of content, written before Phase 1 could be exercised — budgeted as a single
checkbox (0.4) inside Week 1.

Three problems with fully-authored content:

1. It blocks the first usable build by 1-2 weeks of writing.
2. It does not generalise. The seeded curriculum targets exactly one role
   ("Senior Fullstack Engineer"); a second customer with a different target role
   has no curriculum and no mechanism to get one.
3. The plan already half-abandons it: §6.3 tells the interviewer to ask questions
   "drawn from **or inspired by**" the bank, and §6.2's tutor quiz is entirely
   LLM-improvised with no bank at all. Much hand-written content would be
   paraphrased away at runtime regardless.

Fully-generated content solves 1-3 but gives up quality control: the graph
structure (dependency ordering, what counts as one concept) is the part that
carries the author's taste and is hardest for a model to get right, and generated
questions cannot be inspected before they affect a user's proficiency score.

## Decision

Split the curriculum along the authored/generated seam:

- **Authored:** the concept graph — ids, `dependsOn` edges, `summary`,
  `interviewW`. Roughly 40 lines of structure per topic, an afternoon of work.
- **Generated:** quiz and interview questions plus model answers, produced by an
  LLM from each node's `summary`.

Questions are **cached in a first-class `Question` table**, not improvised per
session and not stored as a JSON blob on `Concept`. The table carries `kind`
(QUIZ | INTERVIEW), `difficulty`, `source` ("generated" | "authored") and an
`approved` flag.

Generation timing is **build-time with lazy fallback**: a seeding script
pre-generates and caches questions for shipped topics; any concept without
approved questions generates on first use and caches the result.

Because a lazily-generated question is unapproved at the moment it is used,
sessions may draw an unapproved question **only** when no approved question
exists for that concept, and any proficiency delta derived from an unapproved
question is recorded at **half weight**.

Curriculum therefore lives in the **database**, seeded from TS files — not in TS
modules read directly at runtime as §0.4 originally specified.

## Consequences

**Positive**

- Phase 1 is unblocked in a day instead of a fortnight.
- Reviewing generated questions (~15 min/topic, flipping `approved`) replaces
  hours of writing, while preserving an inspectable, evaluable question set.
- A new target role becomes a seeding job, not a refactor — the path to
  customer #2 and to LLM-generated curricula stays open.
- Hand-written questions added later sit in the same table with
  `source: "authored"` and flow through the same retrieval path.

**Negative**

- Question quality is model-dependent until reviewed; the half-weight rule limits
  but does not eliminate score corruption from a bad unapproved question.
- An approval queue is now a real surface that needs UI (or at minimum a script).
- One-off generation cost per concept, and a latency spike for the first user to
  hit an unseeded concept.

**Follow-on**

- Requires tracking which questions a user has already seen
  (see `UserQuestionExposure` in `CONTEXT.md`); repeats otherwise inflate scores
  by testing recall rather than reasoning.
