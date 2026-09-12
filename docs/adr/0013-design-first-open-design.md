# 13. UI/UX is designed up front, via Open Design

Date: 2026-09-12

## Status

Accepted

## Context

`docs/loop-implementation-plan.md` treats UI as screen descriptions (§7) and
schedules polish for Phase 4. The implicit plan is to build functional screens and
improve them later.

That ordering conflicts with two decisions taken in this session. [[adr-0005]]
makes daily dogfooding the mechanism by which Loop earns its place, and
[[adr-0012]] makes ten real sessions the evidence that decides whether the project
continues. Both depend on the user actually opening the app. A product that is
unpleasant to use does not get opened, and the ten-session review would then
measure "did I use it enough to tell" rather than "did it teach me anything" —
contaminating the one honest signal the project has.

This is the same reasoning [[adr-0009]] used to justify practice mode: a tool the
user avoids trains them less than an easier session they actually run.

An earlier proposal in this session — build unstyled, run ten sessions, design
afterwards — was rejected for that reason, and on a second point of fact: Open
Design's HTML/CSS output is an intermediate artifact, not the shipped UI. A coding
agent transforms the export into Next.js components; behaviour, streaming, WebRTC
and state remain ordinary implementation work. Objections about prototypes being
unable to express interruption handling or audio latency were aimed at a claim
nobody made.

## Decision

**Design the UI/UX up front using Open Design** (`github.com/nexu-io/open-design`),
which drives the locally installed coding-agent CLIs to produce exportable
HTML/CSS shaped by a `DESIGN.md` brand specification and a chosen design system.
The export is then transformed into Next.js by the coding agent; functionality is
built normally.

**`DESIGN.md` is a constraints document, not a style sheet.** It carries the
load-bearing semantics the ADRs impose on the interface, which a design generated
from the category name "interview prep app" would get wrong:

- **Unknown is not zero and not fifty** ([[adr-0002]]). Unassessed concepts are the
  common early state and must read as unmeasured, not as mediocre. A progress bar
  cannot express this.
- **The verdict carries a visible epistemic caveat** ([[adr-0006]]). A confident
  pass/not-ready call, labelled uncalibrated, showing sample size, that a reader
  does not skim past.
- **Three session classes look alike but count differently** ([[adr-0009]],
  [[adr-0010]]): normal, practice, partial. If that is not legible, the
  verdict-integrity argument collapses.
- **The interview screen shows almost nothing** ([[adr-0005]]): no feedback, no
  hints, no correctness signal. A screen with the least content depends most
  entirely on feel — whether it reads as calm focus or as a dead page is nothing
  but UI/UX, which makes it the screen most in need of design attention rather
  than least.

## Consequences

**Positive**

- The app is pleasant enough to open daily, which is what makes the ten-session
  review meaningful rather than a test of tolerance.
- `DESIGN.md` becomes a second constraints document alongside `CONTEXT.md`,
  written before generation — the same move that surfaced the architectural
  defaults as wrong in this session.
- Design exploration happens by rejecting alternatives rather than accepting a
  first generation.

**Negative**

- Open Design is a local-first desktop app driving many CLIs with a large plugin
  and design-system surface; setup and selection can absorb meaningful time
  against [[adr-0005]]'s week-3 milestone.
- The dashboard and report are being designed before there is real data in them,
  so some of that design will be revised once reports exist — the risk
  [[adr-0001]] rejected in the curriculum context, accepted here because
  usability gates the dogfooding loop.
- An export-to-Next.js transformation step sits between design and code, and
  keeping the two in sync as the app evolves is ongoing work.
