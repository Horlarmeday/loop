# Loop — Design System Brief (Open Design)

> Prompt for Open Design, covering GitHub issue #2 — *Design system: tokens, dark
> theme, typography, chart treatment*. Derived from `DESIGN.md` (the brief),
> `CONTEXT.md` (the domain) and `docs/adr/0013-design-first-open-design.md`.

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
