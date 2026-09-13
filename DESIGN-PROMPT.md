# Loop — Design Briefs (Open Design)

> Successive passes given to Open Design. Each pass is self-contained; later
> passes build on the artifact the earlier one produced. Derived from `DESIGN.md`
> (the brief), `CONTEXT.md` (the domain) and `docs/adr/`.
>
> | Pass | Issue | Scope | Status |
> |---|---|---|---|
> | 1 | #2 | Visual foundation — tokens, themes, type, charts, primitives | Delivered → `designs/loop-visual-foundation.html`, Graphite / Cobalt selected |
> | 2 | #6 | Interview room (text) | Delivered → `designs/interview-room.html`, shipped as `/interview/[id]` |
> | 3 | #32 | Session setup — the doorway into the room | Not yet run |

---

# Pass 1 — Design System (issue #2)

> **Delivered.** Three directions were produced; **Graphite / Cobalt** was
> selected and the other two pruned from the export. See
> `tasks/issue-2-design-system.md` for the selection reasoning and the four
> defects fixed before extraction. Retained here as the record of what was asked.

Produce the **visual foundation** every Loop screen will draw on: color tokens,
dark + light themes, a typography scale, spacing/radius/elevation, a chart
treatment designed for a dark ground, and a small set of primitive components.

This is a one-time upfront system slice. **Do not design product screens here** —
the dashboard, interview room, and report are designed in later passes. Your job
is the system those screens will be built from, plus a proof sheet that shows it
working.

---

## 1. What Loop is

An AI interview coach with two engines over one shared proficiency memory: a
**Tutor** that coaches delivery with immediate feedback, and an **Interviewer**
that tests it under realistic, no-feedback conditions. After each interview a
single **Evaluator** pass produces a **Report** — a takeaway sentence, four
dimension scores (1–10), and concept-level **gaps**. Over time Loop issues a
**Readiness Verdict**: a plain pass / not-ready call against a named external bar
("a senior system design loop at a big tech company"), not a percentage.

It is a daily-use instrument for one serious user, not a consumer learning app.
Its entire value depends on the user believing it when it says *you are not
ready*.

## 2. Tone — the single most important instruction

**Instrument shell, coach inside the conversation.**

The chrome — dashboard, report, verdict, history — is a **measuring instrument**.
Neutral, precise, cold, gets out of the way. Its credibility comes from being
cold: a verdict reads more credible from something that looks like a measuring
device than from something that wants the user to feel good.

Warmth exists in exactly one place: **inside tutor/interviewer dialogue**, which
is a conversation with a person-like thing. Give me a message/dialogue treatment
that is a degree warmer — softer surface, comfortable measure, human rhythm —
while still living inside the same token set. A clinical tutor is an unpleasant
tutor.

**A score that dropped is shown dropping.** No softening, no easing, no
reframing.

## 3. Reference

**Linear.** Dense but calm. Muted palette, restrained typography, no decoration,
keyboard-first, high information density without noise. Built for people who open
it every day.

Do not give me: dashboard-template gradients, glassmorphism, glowing cards,
oversized hero numbers, neon accents, rounded-everything, illustration, or
"AI product" purple-blue gradient chrome. If it would look at home on a SaaS
landing page, it is wrong here.

The **report** is the one place that may borrow editorial qualities — longer
measure, more generous leading — because it carries long-form reading
(transcript, model answer, gap notes).

## 4. Theme

**Dark-first.** Light exists as a toggle, not as a parallel design.

Rationale, so you get the hierarchy right: the user preps at night after work,
and the interview screen is dark by design. A light shell would mean a jarring
switch at the start of every session.

Design the **dark theme completely first**. Derive light from it by mapping
roles, not by inverting values. Light must be legibly the same product — same
hierarchy, same restraint, same accent identity — just on a light ground.

## 5. The constraint most likely to be got wrong

**Charts must be designed for a dark ground, not inverted from a light design.**

Sparklines, dimension bars and trend lines need contrast and hue chosen *for*
dark. Inverted light charts look muddy and washed out — this is the failure I
expect and the thing I will check first.

Requirements:
- Design the **dark chart palette first**; derive the light one from it.
- Series colors must be distinguishable on the dark ground at 1px stroke and at
  small size, and must hold up for a colorblind reader (do not rely on hue
  alone for any load-bearing distinction).
- Axis lines, gridlines and labels must recede clearly below the data ink.
- Sparklines must be legible at ~120×28px.
- Define what a **regression** looks like — a declining trend must be as visually
  plain as an improving one, and must not be styled as an alarm/failure state.
  Loop reports; it does not scold.

## 6. Semantics the system must be able to express

These carry meaning from Loop's decisions. A generic "interview prep app" design
system gets all of these wrong, so I need explicit tokens/components for them:

1. **Unknown is not zero and not fifty.** Most concepts are *unassessed* for a
   long time, and that is the common early state — not an edge case. Unmeasured
   must read as *unmeasured*: not a bad score, not an empty progress bar, not a
   zero-length bar, not a grey wall of gloom. I need a distinct visual language
   for "no measurement yet" that is calm and neutral.
2. **Uncalibrated verdict.** The readiness verdict ships with a visible caveat —
   labelled uncalibrated, showing sample size ("based on 0 real outcomes"). The
   caveat must be **readable, not skimmable fine print**, and must not be styled
   as a warning/error. Give me a treatment for confident-but-caveated.
3. **Three session classes that look alike and count differently.** Normal,
   **Practice** (run below system difficulty), **partial** (abandoned but
   evaluated). Practice and partial train and record but are **excluded from the
   verdict**. That distinction must be legible at a glance — give me a marker
   system (not a colored "status pill" soup) that scales across a dense list.
4. **Resumable vs. ended.** A dropped session inside its window is resumable; a
   deliberately ended one is not. The difference must be obvious without
   explanation.
5. **Severity, without moralising.** Gaps carry low / medium / high severity.
   Needs an ordered scale that reads as *magnitude*, not as *danger*.

## 7. Explicitly forbidden

These must not exist in the system at all, so they cannot be reached for later:

- Confetti, celebration animations, success flourishes
- Streak counters, badges, levels, XP, trophies, progress rings that only fill
- Encouraging color psychology on results surfaces — **no green-means-well-done**
- "Great job!" / encouraging micro-copy on any results surface
- Any affordance that rewards showing up rather than improving

Note the consequence for color: **do not build a red/amber/green semantic ramp
for scores.** Score and proficiency color must be a neutral or single-hue
intensity scale that encodes *magnitude*, not *approval*. Reserve any red/green
you define strictly for destructive-action and system-status affordances, and
keep them out of the results surfaces.

## 8. Deliverables

### A. Token set
- **Color**, defined as semantic roles, not raw scales: background (base, raised,
  overlay, sunken), border (subtle, default, strong), text (primary, secondary,
  tertiary, disabled), accent (the single interactive/brand hue) + its hover /
  active / subtle-background variants, focus ring, and a **data** namespace
  (series 1–6, axis, gridline, positive-delta, negative-delta, unmeasured).
  Every role defined for dark and light.
- **Typography**: a full scale with family, size, line-height, weight and
  tracking per step, covering both **dense UI** (dashboard, tables, dense lists)
  and **long-form reading** (report transcript, model answer, gap notes). Name
  the exact typefaces and state fallbacks; prefer widely available or
  self-hostable faces. Include a mono role for code/ids/numerics and specify
  where tabular figures are required (any column of scores or counts).
- **Spacing** scale, **radius** scale, **border widths**, and a restrained
  **elevation** model — on a dark instrument, prefer borders and surface-value
  steps over shadow.
- **Motion**: durations and easings, deliberately minimal. State transitions and
  focus only. Define the **listening / audio-reactive** motion primitive for the
  interview screen — it must convey *system state* ("I am hearing you"), never
  judgement of the answer. Respect `prefers-reduced-motion` everywhere.

### B. Primitive components (system-level, not screens)
Button (primary / secondary / ghost / destructive, incl. disabled + loading),
input, select, textarea, toggle (incl. the theme toggle), tabs, card/panel,
table row, dense list row, keyboard-shortcut hint, tooltip, dialog, inline
banner (info / error only), skeleton/loading, empty state, and the semantic
markers from §6 (unmeasured, practice, partial, resumable, uncalibrated,
severity). Plus the warmer **dialogue/message bubble** treatment from §2.

Every interactive component needs default / hover / active / **focus-visible** /
disabled states. Keyboard-first means the focus ring is a first-class designed
element, not a browser default.

### C. Chart treatment
Concrete specs for: **sparkline**, **horizontal dimension bar set** (the 1–10
report scores), **trend line with axes**, and a **proficiency distribution**
display that can show unmeasured alongside measured. Include stroke weights,
point/marker sizes, label placement, empty-data and single-data-point states.

### D. Proof sheet (required — this is the acceptance artifact)
One page that renders, **side by side in dark and light**:
- the full token palette with role names
- the complete type scale in situ
- every primitive component in every state
- a live sparkline, a dimension bar set, and a trend line
- the six semantic treatments from §6 in context
- a short dialogue exchange in the warm register
- one dense list containing normal, practice, and partial sessions together, and
  one containing unmeasured alongside measured concepts

I should be able to judge the whole system from this page without opening
anything else.

## 9. Technical output constraints

The HTML/CSS export is an **intermediate artifact** — a coding agent transforms
it into Next.js components. So:

- **Tokens must be consumable, not trapped in the export.** Emit them as CSS
  custom properties on `:root` with a `[data-theme="light"]` (and
  `prefers-color-scheme`) override, under a consistent, predictable naming
  convention. A flat JSON/JS token map alongside is welcome.
- Target stack is **Next.js 16 / React 19 / Tailwind CSS v4**, which is
  **CSS-first**: tokens should map cleanly into a Tailwind v4 `@theme` block.
  Prefer semantic role names (`--color-surface-raised`) over literal ones
  (`--color-gray-800`).
- Theming is by data attribute on the root element with a `prefers-color-scheme`
  default — no duplicated component CSS per theme, no class-per-color.
- Plain semantic HTML + CSS. No component-library dependency, no runtime CSS-in-JS,
  no build step assumptions.
- Accessibility is part of the system: WCAG AA contrast for all text roles in
  both themes (state the measured ratios for the borderline ones), visible
  focus on every interactive element, and no meaning carried by color alone.

## 10. How I will judge this

- Dark is clearly the primary design; light reads as the same product, not a
  second one.
- The chart palette was designed for dark — verified by rendering a sparkline
  and a bar set in both themes side by side.
- The type scale genuinely serves both dense UI and long-form reading.
- The register matches Linear: muted, restrained, undecorated, dense but calm.
- No celebratory or gamification component exists anywhere in the system.
- Tokens are consumable by Next.js components, not trapped in the export.
- Unmeasured, uncalibrated, practice and partial are each visually unmistakable.

## 11. What I want back

Three **distinct** directions for the core visual register — differing in ground
value, accent identity, type pairing and density — each rendered as the §8D proof
sheet so they can be compared honestly. I will select one and then ask for
refinement. Do not converge on one direction yourself.

---

# Pass 2 — Interview Room, text mode (issue #6)

> Prompt for Open Design, covering GitHub issue #6 — *Interview room UI (text)*.
> Reads on top of Pass 1's delivered system. Sources: `DESIGN.md` §5 (the brief
> for this screen), `docs/adr/0004` (articulation), `docs/adr/0005` (no-feedback
> interviewer), `docs/adr/0009` (practice), `docs/adr/0010` (abandonment),
> `docs/adr/0013` (design-first).

## 1. What to design

The screen where an interview happens, in **text mode**. One screen, in the
states listed in §7. Voice arrives in a later slice and will reuse this room, so
design the room, not a chat client.

**Build from the delivered system.** `designs/loop-visual-foundation.html` is the
Graphite / Cobalt foundation — tokens, type scale, buttons, dialog, banners,
markers, dialogue register. Use its custom properties and primitives. Do not
introduce new tokens, a new accent, or a second type scale. If the room genuinely
needs something the system lacks, add it in the system's idiom and say so
explicitly in a note.

The foundation already contains a `.focus-room` sketch at 136px inside a proof
sheet. **That sketch is voice-mode and component-scale — it is a starting point,
not the answer.** `tasks/issue-2-design-system.md` records the open question this
pass must settle: whether the room reads as calm focus or as a dead page at full
viewport scale, which a 136px panel cannot decide.

## 2. Why this screen is the hard one

It shows almost nothing: a question, an input, a way out. No feedback, no score,
no hints, no progress. All of that is forbidden by the product's premise — the
interview must feel like a real interview, and real interviews give you nothing
until the end.

**A screen with the least content depends most entirely on feel.** Whether
near-emptiness reads as *calm focus* or as *a dead page* is nothing but design.
Per `docs/adr/0013`, this is the highest-attention screen in the product, not the
lowest. Treat the emptiness as the material you are working, not as space left
over.

Loop's survival depends on being opened daily. This is the screen the user sits
in for 20–45 minutes, at night, after work.

## 3. The composition, decided

These are settled. Do not re-open them; design within them.

**One prompt at a time.** The room shows exactly one interviewer utterance — the
question, or a probe — and the input to answer it. When the user submits, their
answer leaves the screen and the next interviewer utterance replaces the last.
There is no scrolling thread. This is the closest text analogue to a real
interview and to the voice room this becomes.

The consequence you must design around: **a probe arrives with its referent gone
from the screen.** "You named the tradeoff — what breaks first?" appears while
the answer it responds to is no longer visible. That is intended (the transcript
toggle in §4 is the escape hatch), but it means the transition between utterances
carries real weight. A new prompt must be unmistakably *new* without being
startling, and the room must not read as though it forgot what just happened.

**The room is the whole viewport.** Not a panel inside an app shell. Minimal
chrome, no sidebar, no global nav competing with the question.

## 4. Transcript — hidden by default

Hidden behind a toggle, and closed every time the room loads.

**This is not a layout preference.** Reading your own transcribed words while
answering invites self-correction that a real interview does not permit, and
articulation under pressure is the skill Loop exists to train (`docs/adr/0004`).
The transcript belongs in the report afterwards, where reading it is useful.

Design both the closed and open state. Open, it must:

- be clearly a **reference**, subordinate to the live question — not the room's
  new centre of gravity
- keep the current prompt and the input reachable without closing it
- read as long-form (this is the one place in the room that carries accumulated
  reading), while staying inside the room's dark register
- be trivially dismissible, including by keyboard

Design the closed state so the toggle is *discoverable but not inviting*. It
should not feel like the room is withholding something the user is missing.

## 5. Never on this screen

Absent, not merely styled down. If it can be reached for later, it is wrong.

- Correctness feedback of any kind, including implied — no acknowledgement that
  an answer was good, thorough, or short
- Hints, nudges, suggested talking points, "consider mentioning…"
- A score, a rating, a partial evaluation
- **A progress bar, a question counter, a turn counter, a timer, or anything
  implying pace.** The system does hold a per-session turn cap (8 / 16 / 26 by
  length) and a per-question probe budget (1 / 2 / 3). **These numbers exist and
  must never be visible or inferable.** Do not render "question 3", "turn 7 of
  16", a segmented pill row, or dots that fill.
- Encouraging micro-copy anywhere
- The system-owned difficulty value (1–5). Even shown neutrally it reads as a
  performance signal.

The user may see what they chose: topic, style, length. Quietly, as context, not
as a status readout.

## 6. Tone inside the room

The interviewer's words are **dialogue** — the one warm register in the product
(`DESIGN.md` §1). The foundation's `.dialogue` / `.bubble` treatment is the
reference: softer surface, comfortable measure, human rhythm.

Everything around the words — the chrome, the controls, the end-session dialog —
stays instrument-cold.

Do not put the interviewer in a chat bubble with an avatar and a name badge. It
is a voice in a room, not a contact in a messaging app. The question should feel
**lit**, in the foundation's language: it is the one thing on screen with
presence.

## 7. States to deliver

Each as a full-viewport screen, dark and light, at desktop and ~400px.

**a. Question asked, room idle.** The opening state, and the one that decides
whether the design succeeds. Nothing has happened yet. The question is lit, the
input waits, the room is quiet.

**b. Answering.** The user is typing a long answer. Show it at realistic length —
a senior engineer's system-design answer is several paragraphs, not one line. The
input must grow without the question falling out of the room or the layout
lurching. Include the submit affordance and its keyboard hint (the foundation has
`⌘ ↵`).

**c. Waiting for the interviewer.** The answer is submitted and gone; the model
is generating. This is the one moment the room owes the user a signal, because
latency here is real and silence is ambiguous — the same argument `DESIGN.md` §5
makes for the voice room's audio-reactive element. **It conveys system state, never
judgement**: it must not read as the interviewer thinking hard about a weak answer.
No spinner-in-a-box. Design something that belongs in this room.

**d. Probe arriving.** The follow-up has replaced the question, referent gone per
§3. Show how the room marks that this is a *follow-up* rather than a new question —
if it marks it at all. Argue your choice.

**e. Transcript open.** Over a live question, mid-interview. Show several turns of
accumulated exchange, per §4.

**f. Ending — the dialog.** The end control is always visible and always reachable
(the user must never feel trapped), and it confirms before acting, because ending
is irreversible and costs the session. **Use the foundation's existing copy
verbatim:**

> **End this session?**
> This interview will be evaluated as partial and excluded from the readiness
> verdict.
> `[Keep working]` `[End session]`

Design the resting end control too — visible, reachable, and not competing with
the question for attention.

**g. Interview complete.** The room after the interview ends — by the user, or on
its own when the machine reaches its limit. **All endings look identical.** No
reason is given, because naming "we're out of time" retroactively reveals the turn
cap the user must never pace against. The report does not exist yet at this moment
(the Evaluator runs afterwards), so this state says the interview is complete and
the report is being prepared. It is a real state with a real dwell time, not a
flash before a redirect. Copy in this register:

> This interview is complete.
> Your report is being prepared.

**h. Practice room.** Identical to (a) except that the room is legibly a practice
session *while it runs* — not only afterwards in history. A practice session is
run below system difficulty and is **excluded from the Readiness Verdict**
(`docs/adr/0009`); if the user forgets that mid-session, the verdict's integrity
argument weakens. Use the foundation's `practice` marker. Persistent, quiet, never
a badge and never a warning.

**i. The interviewer failed.** The model call failed mid-turn. The system
distinguishes these, and they are not the same message: provider temporarily
unavailable (retryable), quota exhausted (retryable later, with a wait), and an
unusable response (retryable now). The answer the user already wrote **must not be
lost** — that is the failure that would actually make them close the tab. Offer
retry, and offer ending. The foundation's error banner is the reference; keep it
a banner, not a modal, and never echo raw error text.

**j. Session expired.** Text sessions are swept after **30 minutes of silence**
and, unlike voice, **are not resumable** (`docs/adr/0010`). The user returns to a
dead room. Tell them plainly what happened, and that the session may still be
evaluated as partial if they answered enough. No blame, no "are you still there?"
theatrics. Distinguish this clearly from (g) — one is a finished interview, the
other is an interrupted one.

## 8. Accessibility and interaction

- **Keyboard-first.** The whole room is operable without a mouse: submit, toggle
  transcript, end session. Show the focus-visible state on every control — the
  foundation makes the focus ring a designed element.
- Carried requirement from Pass 1's D5: **every label paired with its control**
  via `for`/`id` or wrapping. Zero "no label associated with a form field"
  console issues.
- A new interviewer utterance replacing the old one is a change a screen-reader
  user must be told about. Say how you have handled that (live region, focus
  move, or otherwise).
- Respect `prefers-reduced-motion` on every transition, including the waiting
  state in (c).
- WCAG AA for all text in both themes. The room is dim by design; verify rather
  than assume, and state the ratios for anything borderline.

## 9. Output

Same technical constraints as Pass 1 §9 — plain semantic HTML + CSS, tokens as
custom properties, `data-theme` for light, no component library, no build step,
Tailwind v4 / React 19 / Next.js 16 as the destination.

Additionally:

- **Consume the foundation's tokens; do not redefine them.** The room's stylesheet
  should read as an extension of `designs/loop-visual-foundation.html`, not a
  parallel system.
- Deliver as **one page containing all ten states** (§7 a–j), each labelled, dark
  and light, so the set can be judged together — the same acceptance-artifact
  shape as Pass 1's proof sheet.
- Static shape and feel only. Streaming, input handling, state and the machine
  behind it are ordinary implementation work (`docs/adr/0013`).
- Where a state implies a transition (answer leaving, prompt arriving, transcript
  opening), describe the intended motion in a note. Do not build a JS prototype.

## 10. How I will judge this

- **State (a) reads as calm focus, not a dead page.** This is the whole issue and
  it is a judgement call — the reason issue #6 is HITL. Everything else is
  secondary to it.
- The question feels lit and present; the room feels like somewhere to think.
- Nothing on screen tells the user how they are doing or how far through they are —
  including by implication, arrangement, or count.
- The transcript is genuinely hidden, and opening it does not turn the room into a
  chat log.
- The end control is obviously available at every moment, and ending is
  deliberate rather than accidental.
- Practice is unmistakable while the session runs.
- The failure and expiry states feel designed, not bolted on — they are common
  cases here, not edge cases.
- It is recognisably the same product as the Pass 1 foundation, built from its
  tokens rather than beside them.

---

# Pass 3 — Session Setup, the doorway into the room (issue #32)

> Prompt for Open Design, covering GitHub issue #32 — *Session setup screen + the
> way into the room*. Reads on top of Pass 1's foundation and Pass 2's delivered
> room. Sources: `DESIGN.md` §1, §5, §7 · `docs/adr/0009` (the system owns
> difficulty; practice is the escape hatch) · `docs/adr/0006` (a verdict the user
> would believe) · `docs/adr/0012` (opened daily) · `docs/adr/0013` (design-first).

## 1. What to design

The screen that starts an interview. Four choices and one action:

```
[ topic ]  [ style ]  [ length ]
[ ] Practice — excluded from the Readiness Verdict
[ START INTERVIEW ]
```

Submitting creates the session and goes straight into the room. There is no
confirmation step, no summary page, no "review your settings" interstitial.

**Build from the delivered system.** `designs/loop-visual-foundation.html` is the
Graphite / Cobalt foundation — tokens, type scale, buttons, fields, markers.
`designs/interview-room.html` is the room this screen opens onto. Use their custom
properties and primitives. Do not introduce new tokens, a new accent, or a second
type scale. If the screen genuinely needs something the system lacks, add it in
the system's idiom and say so explicitly in a note.

## 2. Why this screen is harder than it looks

**It is the one place a user expects a difficulty dial, and it must not have one.**
`docs/adr/0009` gives difficulty to the system, because a readiness verdict the
user would believe cannot coexist with a user who picks an easy interview on a bad
day and banks a flattering report. The API enforces this — the input schema is
`.strict()` and rejects a supplied `difficulty` — but a *design* that implies a
difficulty control, or that reads as "configure your interview", is fighting the
decision the schema is defending. The absence must feel like it was never on
offer, not like a control was removed.

**It is the screen before the calm one.** The room is a focused dark space with a
lit question and almost nothing else. Arriving there from a busy configuration
form is a jolt. This screen is the *doorway* to that room — same register, same
quiet — not a settings page bolted to its front.

**It is the front door of a product that must be opened daily** (`docs/adr/0012`).
It is seen more often than any other screen, and it is seen at the moment the user
has the least momentum: at night, after work, deciding whether to do this at all.
Friction here costs sessions. So does ceremony.

## 3. The composition, decided

Settled. Do not re-open these; design within them.

**One screen, no steps.** Not a wizard, not a multi-step flow, not a modal over a
dashboard. Every choice is visible at once and the action is always reachable.

**All four choices carry a working default, so the screen is answerable by
pressing one button.** A user who wants to just start must be able to. The
defaults are a real design surface: the screen should look complete and
intentional on arrival, not blank and demanding.

**Practice sits level with the other three choices.** It is a peer input, not a
footnote, not a region set apart, not an advanced disclosure. `docs/adr/0009`
keeps practice available precisely so the tool stays pleasant to open daily — the
same reasoning as `docs/adr/0013`. It must read as a normal thing to choose while
stating its cost plainly: **this one does not count toward the Readiness Verdict.**
Not a warning, not a demotion, not a confession. The foundation's `practice` marker
is the reference, and issue #6 already built the in-room marker this screen's
promise must match.

**The exact option values are fixed by the API.** Use these labels verbatim — they
are what the room displays on arrival, and the doorway must not name things
differently from the room behind it:

- **Topic** (six): System design · Frontend internals · Backend & REST APIs ·
  Node.js · Postgres · Behavioural
- **Style** (three): Startup · Big tech · Tough
- **Length** (three): Quick · Standard · Deep

**Topic treatment is yours to choose.** Six fixed values, and the constraint is
that it must not read as a settings page. Argue your choice in a note.

**Style and length need to mean something.** "Tough" and "Deep" are the two most
likely to be misread as difficulty. They are not: style is a flavour of
interviewer, length is how long you sit there. If a one-line gloss per option is
what keeps the user from reading them as a difficulty ramp, design that gloss —
quietly, as description, never as a scale. Do not order, number, or ramp them.

## 4. What must never appear

Absent, not merely styled down. If it can be reached for later, it is wrong.

- **A difficulty control of any kind** — including a slider, a level, a number, a
  "hard mode" toggle, or style/length presented as an ordered difficulty ramp
- **Any performance information** — a readiness score, a verdict, a proficiency
  summary, a trend, a streak, a "you last scored…", a suggested topic framed as a
  weakness. That is the dashboard's job (#11), not the doorway's
- Token counts, cost readouts, session ids, phase or state badges — everything the
  current debug harness shows
- Encouraging micro-copy. No "You've got this", no "Ready to level up?"
- A timer, a question count, or anything implying the session's shape. The turn cap
  and probe budget exist per length and **must never be visible or inferable** —
  do not render "8 questions", "~20 min", or a dots/segments preview

The user may see what they are choosing. Nothing about how they have performed.

## 5. Tone

Instrument, not invitation. This is the shell register from `DESIGN.md` §1 —
neutral, precise, gets out of the way. The warmth in this product lives inside
interviewer dialogue, and there is no dialogue on this screen.

But cold is not the same as austere, and this is the screen that has to be
*inviting enough to open daily* while promising nothing. That tension is the
design problem. A screen that feels like a form is wrong; a screen that feels like
a landing page is more wrong.

One quiet line of orientation is permitted — what this is, what happens next. Not a
hero, not a tagline, not a value proposition.

## 6. States to deliver

Each as a full-viewport screen, dark and light, at desktop and ~400px.

**a. Default / resting.** The screen on arrival, defaults already chosen, ready to
submit. **This is the state that decides whether the design succeeds** — it is what
the user sees every single day.

**b. Practice selected.** The same screen with practice on. Show how the screen
acknowledges the cost without scolding — and how that reads as a legitimate choice
rather than a downgrade.

**c. Starting.** The action is pressed and the session is being created. Brief but
real — a request is in flight and it can fail. It must not look like the room
loading; the room has its own designed entry.

**d. Creation failed.** `POST /api/sessions` failed — provider unavailable, or the
request was rejected. The user's four choices **must not be lost**. Offer retry.
The foundation's error banner is the reference: keep it a banner, not a modal, and
never echo raw error text.

**e. Empty / first run.** The very first time, before any interview exists. Nothing
to summarise and nothing to resume. It must not feel broken or unfinished, and it
must not compensate with encouragement.

## 7. Accessibility and interaction

- **Keyboard-first.** Every choice reachable and settable without a mouse, and the
  action submittable from anywhere on the screen. Show focus-visible on every
  control — the foundation makes the focus ring a designed element.
- **Every label paired with its control** via `for`/`id` or wrapping. Zero "no
  label associated with a form field" console issues. This is a carried
  requirement from Pass 1 and a defect Pass 2's export actually shipped.
- Grouped choices (topic, style, length) need accessible grouping — a `fieldset`
  and `legend`, or an equivalent that a screen reader announces as a set.
- The practice opt-in's cost must be *programmatically* associated with the
  control, not merely adjacent text.
- Respect `prefers-reduced-motion` on every transition, including (c).
- WCAG AA for all text in both themes; state the ratios for anything borderline.

## 8. Output

Same technical constraints as Pass 1 §9 — plain semantic HTML + CSS, tokens as
custom properties, `data-theme` for light, no component library, no build step,
Tailwind v4 / React 19 / Next.js 16 as the destination.

Additionally:

- **Consume the foundation's tokens; do not redefine them.** The stylesheet should
  read as an extension of `designs/loop-visual-foundation.html`, not a parallel
  system. Pass 2's export redeclared the entire palette inline — do not repeat that.
- Deliver as **one page containing all five states** (§6 a–e), **each with a
  visible caption naming it**, dark and light, so the set can be judged together.
  Pass 2's export labelled its states only via `data-state` and a JS switcher,
  which made the set hard to judge as a whole. Caption them.
- Static shape and feel only. Submission, validation, routing and state are
  ordinary implementation work (`docs/adr/0013`).
- Where a state implies a transition (starting, failing, entering the room),
  describe the intended motion in a note. Do not build a JS prototype.

## 9. How I will judge this

- **State (a) reads as a doorway to a calm room, not a settings page.** This is the
  whole issue and it is a judgement call — the reason #32 is HITL. Everything else
  is secondary.
- Nothing on screen suggests difficulty is selectable, or that it exists as a dial
  the user was denied.
- Nothing on screen tells the user how they are doing, or have done.
- Practice reads as a legitimate, unembarrassing choice whose cost is unmistakable.
- Style and length read as *kinds*, not as a difficulty ramp.
- The screen is answerable in one keypress, and looks complete on arrival.
- It is recognisably the same product as the room it opens onto, built from the
  foundation's tokens rather than beside them.
