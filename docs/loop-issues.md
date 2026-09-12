# Loop — Issue Breakdown

> Vertical slices (tracer bullets) derived from `docs/loop-prd.md`.
> Not yet published: no issue tracker or label vocabulary is configured for this
> project and it is not under version control. Publish with the `ready-for-agent`
> triage label once a tracker exists, in dependency order so "Blocked by" can
> reference real identifiers.

**Labels:** `api` slices have no design dependency and run ahead freely.
`client` slices carry `needs-design` until their screen design lands — that is a
readiness state, not a blocker reference, so it stays visible which client issues
are actually grabbable.

**Types:** AFK can be implemented and merged without human interaction. HITL
needs a human for a design review or an architectural judgement.

---

## Foundation

### 0. Walking skeleton
`api` · AFK · Blocked by: none

Next.js + TS scaffold, ESLint with the no-vendor-imports rule, Prisma + Neon with
a first migration covering `User`, `Session`, `Message`, and the `LanguageModel`
seam with one provider adapter wired.

Deliberately excluded: the full schema (tables arrive with the slices that need
them), the job runner, CI, Playwright, any auth beyond the single-user stub.

- [ ] A route sends a hardcoded prompt through `getModel()` and persists the
      response as a `Message` row
- [ ] Vendor SDK imports outside the provider directory fail lint
- [ ] Migration runs clean against a fresh database

### 1. Design system
`client` · HITL · Blocked by: none

Tokens, dark theme, typography scale, chart treatment. The foundation every
screen draws on — per-screen design happens per client issue, but the system
itself is one-time and upfront.

- [ ] Dark-first palette with light as a toggle, not a second design
- [ ] Charts designed for dark ground, not inverted from light
- [ ] Linear-adjacent register: dense but calm, muted, restrained, no decoration
- [ ] No celebratory affordances exist in the system (no confetti, badges,
      streak components)

### 2. Curriculum graph
`api` · AFK · Blocked by: 0

Concept graph authored by hand and seeded into the database: ids, `dependsOn`
edges, summaries, `interviewW`. Plus the `validate` function.

Comes before the first interview because everything downstream needs it — the
evaluator's concept enum, proficiency rows, lesson paths, difficulty derivation —
and it is an afternoon of authoring.

- [ ] Four topics seeded with ~10 concepts each
- [ ] `validate` rejects cycles, orphans, unresolved dependencies and
      unreachable concepts
- [ ] Graph is seeded from TS source into the database, not read from source at
      runtime

---

## First interview

### 3. Session + one interviewer turn
`api` · AFK · Blocked by: 0, 2

The integration slice: create a Session, parse `SessionConfig`, send one
interviewer turn through the seam, persist both sides. Proves routing, config
parsing and persistence end to end. Questions are drawn from a small hand-seeded
set tied to real concept ids.

- [ ] A session can be created with a validated config
- [ ] One interviewer question is generated and persisted with its concept id
- [ ] An answer is persisted against the session
- [ ] Token counts recorded per message

### 4. Interview state machine
`api` · AFK · Blocked by: 3

The logic slice: ASKING / ANSWERED / PROBING* / SCORING as a pure reducer, probe
counter, turn limits, completion.

**Includes persona robustness** (reframed from "prompt-injection hardening" — it
is core interview behaviour, not security work): the interviewer never answers a
question the candidate asks, acknowledging and redirecting instead, and
interviewer output carries no solution content before the report. A candidate
saying "I'm not sure, is it write-through or write-behind?" is a legitimate
answer containing a question and will occur constantly.

- [ ] Transitions unit-tested exhaustively, no model call
- [ ] Probe count respected per question
- [ ] Interviewer redirects candidate questions rather than answering them
- [ ] No correctness signal, hint or feedback reaches the candidate mid-session

### 5. Interview room UI (text)
`client` · HITL · Blocked by: 1, 4

- [ ] Transcript hidden by default, revealable by toggle
- [ ] No feedback, score, hint or progress indicator present
- [ ] Obvious end-session control
- [ ] Reads as calm focus rather than a dead page

### 6. Evaluator + report job
`api` · AFK · Blocked by: 4

One evaluator pass per completed session, run as a Postgres job row: written
`PENDING` at session end, triggered by the ending request, swept by cron as
safety net. Concept ids constrained by dynamic `z.enum` over in-scope concepts;
one retry with the validation error injected; unmatched ids dropped and logged.

- [ ] Report persists with dimensions, strengths, gaps, model answer, overall
- [ ] Gaps and strengths bind to real concept ids; hallucinated ids never write
- [ ] Second failure marks the report failed and preserves the transcript
- [ ] Orphaned `PENDING` rows are recovered by the sweep
- [ ] Prompt assembled cache-stable-first (system and question context ahead of
      volatile transcript)

### 7. Report UI
`client` · HITL · Blocked by: 1, 6

- [ ] Ordered takeaway → model answer → dimension scores → gaps
- [ ] Scores shown plainly, unsoftened
- [ ] Every gap links to a drill
- [ ] `partial` and `practice` reports visibly distinct from full ones

---

## Memory

### 8. Gaps → proficiency writes
`api` · AFK · Blocked by: 6, 2

`UserConceptProficiency` lands here, including `assessed` and the SM-2 columns
(kept from this migration though the scheduler ships later). Proportional deltas,
half-weight rule, bidirectional interview writes.

- [ ] Score moves a fraction of the distance to the bound, not a flat step
- [ ] A strong interview answer raises proficiency; a gap lowers it by severity
- [ ] Deltas from unapproved questions apply at half weight
- [ ] Readiness averages exclude unassessed concepts

### 9. Generated questions
`api` · AFK · Blocked by: 2

Build-time generation with lazy fallback, cached in the `Question` table with
`kind`, `difficulty`, `source`, `approved`. Exposure tracking so a question is
never asked twice.

**Includes the approval script.** Shipping the gate without a path through it
would leave every concept unapproved, making the half-weight rule the permanent
default rather than a rare fallback.

- [ ] Seeding script generates and caches questions per concept
- [ ] An unseeded concept generates on first use and caches the result
- [ ] Sessions draw unapproved questions only when no approved one exists
- [ ] `approve --topic <id>` walks questions for review in the terminal
- [ ] A user is never asked the same question twice

### 10. Baseline interview + assessed state
`api` · AFK · Blocked by: 8, 9

Runs at fixed default difficulty — a measurement instrument does not adapt while
measuring. Includes **active topic selection** (not `targetRole`: nothing reads a
stored role string, so the field is removed or made honest).

- [ ] Baseline marks covered concepts assessed and seeds their scores
- [ ] Unassessed concepts remain unknown rather than defaulting to a score
- [ ] Topic selection drives baseline scope and dashboard contents

### 11. Next-action dashboard
`client` · HITL · Blocked by: 1, 8

- [ ] Page answers "what should I do right now" with one primary action
- [ ] Quiet readiness line per topic, including "not yet measured"
- [ ] Trend sparkline and review queue count in a secondary strip
- [ ] Trend shows regression as plainly as progress
- [ ] Full proficiency map behind a deliberate click
- [ ] No streaks, badges or manufactured urgency anywhere

---

## Voice

### 12. Voice seam + provider adapter
`api` · AFK · Blocked by: 4

`VoiceSession` interface and a realtime provider adapter, with text over the same
persona as the fallback path.

- [ ] Interviewer persona runs over the voice seam
- [ ] Provider error mid-session degrades to text without dropping the session
- [ ] Mic-to-first-audio latency logged per session

### 13. Voice interview room
`client` · HITL · Blocked by: 1, 5, 12

- [ ] Mic capture, audio playback, interruption mid-answer
- [ ] Audio-reactive listening indicator — system state, never judgement
- [ ] 700–1200ms configurable pause before first audio after each user turn
- [ ] p50 mic-to-first-audio under 1.2s on a production deploy
- [ ] Provider kill-switch test: session continues in text

**Note:** this slice carries the ADR 5 escape hatch. If voice is not working by
end of week 3, work stops to fix it with a hard two-week ceiling; past that, text
ships and ADR 5 is formally superseded rather than silently ignored.

### 14. Abandonment, resumption, partial evaluation
`api` · AFK · Blocked by: 6, 12

- [ ] Voice sessions sweep 3 minutes after transport loss; text 30 minutes after
      last message
- [ ] Voice sessions resumable within the window regardless of cause
- [ ] A deliberately ended session is not resumable
- [ ] Abandoned sessions with ≥3 substantive answers produce a `partial` report
- [ ] "Substantive" is defined by more than a message count

---

## Verdict

### 15. System-owned difficulty + practice mode
`api` · AFK · Blocked by: 8

- [ ] Difficulty derived from proficiency in the concepts in scope
- [ ] User selects topic, length and style; never difficulty
- [ ] Sessions below system difficulty run but are marked `practice`
- [ ] Practice sessions train and record but are excluded from the verdict

### 16. Readiness verdict + calibration
`api` · AFK · Blocked by: 10, 15

- [ ] Pass / not-ready against a named external bar, with the blocking reason
- [ ] Labelled uncalibrated with sample size while evidence is thin
- [ ] Biased toward "not ready" while n is small
- [ ] Practice and partial sessions excluded

### 17. Verdict + trend UI
`client` · HITL · Blocked by: 11, 16

- [ ] Calibration caveat is readable, not skimmable fine print
- [ ] Verdict reads as a measurement, not a scolding

### 18. Real interview outcome capture
`api` + `client` · AFK · Blocked by: 16

- [ ] A real interview outcome is recorded against the standing verdict
- [ ] Prediction accuracy visible over time

### 19. Report feedback capture
`api` + `client` · AFK · Blocked by: 7

- [ ] Thumbs up/down plus optional note persisted per report
- [ ] Feedback queryable as an eval set

---

## Quality

### 20. Golden transcripts + variance gate
`api` · HITL · Blocked by: 6

- [ ] Three transcripts per topic at known quality (strong, mediocre, weak)
- [ ] Evaluator ranks and bands them correctly
- [ ] Dimension scores within ±1 across 5 runs at temperature 0
- [ ] Gate triggered by changes to evaluation code or the routing table, plus
      manual invocation — not every push

**Expected to fail on first run** against an unanchored rubric. The fix is
concrete rubric anchors, never a looser threshold or a retry.

---

## Tutor

### 21. Tutor engine
`api` · AFK · Blocked by: 8, 9

Branches on proficiency: articulate-first when the user already knows the
concept, teach when they do not. Structurally cannot work before proficiency data
exists, which is why it lands here rather than earlier.

- [ ] Decent proficiency triggers "explain this as you would to an interviewer",
      followed by a critique of the articulation
- [ ] Low or unassessed proficiency triggers explanation first
- [ ] Moves on rather than lecturing after one failed re-quiz
- [ ] Lesson paths respect concept dependencies

### 22. Lesson UI + gap→drill link
`client` · HITL · Blocked by: 1, 21, 7

- [ ] Streaming lesson chat with inline quiz
- [ ] End-of-lesson recap
- [ ] A gap in a report is one click from a drill on that concept

---

## Deferred

Not sliced, with the reason each is safe to defer:

- **SM-2 scheduler and review queue** — columns exist from slice 8; spaced
  repetition only pays out over months, and "lowest-scoring assessed concepts" is
  a near-identical queue for one user at a fraction of the complexity.
- **Onboarding screen** — topic selection folds into slice 10; the single-user
  stub makes the rest a config file.
- **Approval-queue UI** — the script in slice 9 covers it. An in-session "flag
  this question" control is the better long-term instrument.
- **Multi-tenant security** — input sanitisation, rate limiting, hostile-user
  modelling. Not real threats with one user; persona robustness (the part that is
  real) ships in slice 4.
- **Generated curricula for arbitrary roles** — the path stays open because
  curriculum is data, but nothing needs it yet.
