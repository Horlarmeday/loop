# 5. Voice moves to Phase 1; the interviewer ships before the tutor

Date: 2026-09-12

## Status

Accepted

## Context

`docs/loop-implementation-plan.md` schedules voice as Phase 3 (weeks 8-10),
behind the text MVP and the intelligence layer, which positions it as polish.

Two facts pull against that placement.

**Voice is the only mode that tests the core skill.** [[adr-0004]] established
that the skill Loop trains is articulation under pressure — explaining a known
concept in ~90 seconds with tradeoffs named unprompted. Typing an answer permits
editing, pausing and re-reading, none of which exist in a live interview. A
text-only interviewer is therefore a prototype of a different product, and the
user has confirmed voice is core rather than a nice-to-have.

**There is no deadline.** The user has no specific interview date, so nothing in
a 12-week plan supplies a forcing function, and §4.5's "dogfood daily" step sits
*after* everything is built — meaning ~10 weeks of construction before Loop
trains the user for a single interview. Ten real sessions will teach more about
what Loop should be than six weeks of hypothesised features.

## Decision

**Voice moves into Phase 1**, alongside the interviewer.

**The milestone replaces the deadline:** "I used Loop to prepare for a real
interview", targeted at week 2-3. Phase 1 collapses to the minimum that achieves
it — baseline/mock interviewer, evaluator, report. The tutor, dashboard, review
queue and SM-2 scheduler all move after the first ten real mock interviews.

**De-risking:** the interviewer is built against the `VoiceSession` seam (§5.2)
from the first commit, with text shipping as the fallback path over the same
persona. §5.2 already specifies text-over-same-transport as graceful degradation;
this decision makes that path load-bearing from day one rather than an error
handler. Work is therefore never blocked on the voice integration, but text is
never the destination either.

**Escape hatch.** Voice-first in a solo project with no deadline puts the hardest
integration first with no forcing function, and the failure mode is text quietly
becoming the destination. So the hatch is explicit: if voice is not working by
**end of week 3**, stop feature work and fix voice, with a hard **two-week
ceiling**. Past that ceiling text ships as the primary mode and this ADR is
formally superseded — not silently ignored. The value is in the escape hatch
being written down, not in which branch is taken.

## Consequences

**Positive**

- The product's central claim is testable in week 3 instead of week 10.
- Feature decisions after Phase 1 are informed by real usage rather than
  speculation.
- The riskiest integration (LiveKit + Realtime API + interruption + latency
  budget) is confronted while the surrounding system is still small.

**Negative**

- The first working build depends on the hardest integration in the project; any
  of LiveKit, the Realtime API, interruption handling or the latency budget can
  absorb a week alone.
- The tutor — half the product as originally conceived — is deferred, so the
  "two engines, one memory" loop does not exist until later.
- Proficiency data arrives only from interviews at first, leaving [[adr-0002]]'s
  quiz-side deltas unexercised and unvalidated for longer.
- Voice cost per session was assumed to be materially higher than text. This was
  later measured and proved false — realtime audio runs ~2-8c per 30-minute
  session, comparable to the text path. See [[adr-0007]].
