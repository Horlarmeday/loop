# Issue 2 — Design system: tokens, dark theme, typography, chart treatment

Branch: `issue-2-design-system`
Design source: `designs/loop-visual-foundation.html` (Open Design export, three directions)
Brief: `DESIGN.md` · generation prompt: `DESIGN-PROMPT.md` · decisions: `docs/adr/0002`, `0004`, `0005`, `0006`, `0009`, `0010`, `0012`, `0013`

## Status

Design export received and analysed. Three directions delivered (Graphite/Cobalt,
Slate/Cyan, Ink/Amber), each as a dark+light proof sheet. **Direction selected:
Graphite / Cobalt.** Four defects must be fixed before extraction to Next.js.

## Analysis findings (verification evidence in Review section)

### Acceptance criteria from the issue

| Criterion | Result |
|---|---|
| Dark theme primary; light a toggle, not a parallel design | Pass |
| Chart palette designed for dark, verified by rendering sparkline + bar set both themes | Pass |
| Typography covers dense UI and long-form reading | Pass |
| Register matches Linear: muted, restrained, undecorated | Pass |
| No celebratory or gamification components exist | Pass as components; see D1 for a color concern |
| Tokens consumable by Next.js, not trapped in the export | Partial — see D4 |

### Direction decision

**Graphite / Cobalt**, because the brief's core instruction is instrument
credibility and cobalt reads as a data hue rather than a brand hue. Its
`series-2` is a clean teal (169°), so it carries no approval-coded fill on
results surfaces.

Rejected:

- **Ink / Amber** — the strongest report-reading direction, but amber-as-accent is
  warm at exactly the register `DESIGN.md` §1 wants cold, and in light mode
  `--color-accent` and `--color-series-1` are the same value (`#815f16`), so the
  chart primary and the interactive hue collapse into one color.
- **Slate / Cyan** — not eligible until D1 is fixed.

## Tasks

### D1 — Remove the approval-coded hue from results surfaces (Slate) · low effort

Slate's `--color-series-2` is hue **84° (dark) / 82° (light)** — a lime/olive —
and it renders on the "Trade-offs" dimension bar and the proficiency
distribution. `DESIGN-PROMPT.md` §7 forbids green-means-well-done on results
surfaces; a 5/10 in yellow-green reads as approval. Graphite and Ink use teal
(166–171°) in the same slot.

- [ ] Retune Slate `--color-series-2` to a non-approval hue (teal/blue family),
      dark first, then derive light
- [ ] Re-verify ≥3:1 against `--color-background-raised` in both themes
- [ ] Re-verify pairwise separation against `series-1` and `series-5`

Acceptance: no series hue in 60–150° appears on any results surface (dimension
bars, proficiency distribution, score strip) in any direction.

*Not blocking Graphite extraction — Graphite is clean. Fix before Slate is ever
reconsidered, or drop the unused directions from the file.*

### D2 — Fix the undefined `var(--accent)` token · trivial effort

`designs/loop-visual-foundation.html:30` — `.marker.resumable::before` sets
`border-color:var(--accent)`, but the token is `--color-accent` everywhere else.
It resolves to nothing and falls back to inherited `rgb(183,188,197)`
(text-secondary) instead of the accent.

Resumable vs. ended is one of the four states `DESIGN.md` §7 requires to be
"obvious without explanation", so the defect sits on a load-bearing element.

- [ ] Change `var(--accent)` to `var(--color-accent)`
- [ ] Confirm computed `border-color` equals the accent in all three directions,
      both themes

Acceptance: computed `::before` border-color on `.marker.resumable` equals
`--color-accent` for each direction/theme pair.

### D3 — Restore tabular figures and mobile visibility on the trend delta · low effort

`:34` — `.session-score` and `.concept-row output` both set
`font-variant-numeric:tabular-nums`; `.delta` computes to `normal` despite being
a column of numbers in a dense list.

`:38` — `@media(max-width:680px)` sets `.session-row .delta{display:none}`.
`DESIGN.md` §4 makes the trend the only thing answering "am I actually getting
better" and requires regression shown as plainly as progress. Hiding it on mobile
removes the honest-return mechanism on the form factor most likely to be opened
daily.

- [ ] Add `font-variant-numeric:tabular-nums` to `.delta`
- [ ] Keep the delta visible under 680px; drop or truncate a lower-value column
      instead (candidate: `.session-sub` duration)

Acceptance: delta renders with tabular figures at every breakpoint, and a
regressing session still shows its drop at 400px width.

### D4 — Lift the chosen palette out of demo scope · medium effort

Only `:root` (Graphite dark) and `:root[data-theme="light"]` are extractable. The
other five palettes are scoped to `.theme[data-direction="…"][data-theme="…"]`,
which is proof-sheet scaffolding. `src/app/globals.css` still contains the
Next.js starter tokens (`--background:#ffffff`, `font-family:Arial`), so this is
a replacement rather than a merge.

- [ ] Lift Graphite dark to `:root`, Graphite light to `:root[data-theme="light"]`
      plus the `prefers-color-scheme` default
- [ ] Replace the starter tokens in `src/app/globals.css`
- [ ] Map semantic roles into a Tailwind v4 `@theme` block (role names, not
      literals: `--color-background-raised`, never `--color-gray-800`)
- [ ] Wire the `data-theme` attribute on `<html>` in `src/app/layout.tsx`
- [ ] Self-host or declare the Geist / Geist Mono faces with real fallback stacks
- [ ] Delete `--color-positive-delta` if Q1 below resolves to "unused by design"

Acceptance: a component can consume `var(--color-background-raised)` and
`text-…` Tailwind utilities with no `.theme[data-direction]` wrapper, and the
light toggle works via `data-theme` alone.

### D5 — Export-stage accessibility · low effort

36 inputs have no `for`/`id` label pairing (labels are siblings). Chrome reports
"No label associated with a form field" ×36. The 6 toggles are correctly
`role="switch"` buttons and are not part of that count.

- [ ] Pair every label with its control via `for`/`id` (or wrap) during the
      Next.js extraction

Acceptance: zero "no label associated" issues in the console for any screen
built from these primitives.

### Housekeeping

- [x] Remove the byte-identical duplicate of the design export at the repo root
      (kept `designs/loop-visual-foundation.html`)

## Open questions

1. **Should `--color-positive-delta` exist?** Declared in all six themes, used
   nowhere — only `.delta.down` is styled. Arguably correct that an improving
   score needs no special color, but then the token should be deleted so it
   cannot be reached for later. Decide before D4 lands.
2. **Session-class legibility at real density.** The three classes are proven in
   a 3-row list. `DESIGN.md` §7 claims legibility "at a glance"; stress-test at
   ~20 mixed rows during the history-screen pass.
3. **Interview room at full-screen scale.** `.focus-room` is proven at 136px
   min-height inside a proof sheet. `DESIGN.md` §5 calls this the
   highest-attention screen and warns near-emptiness reads as either calm focus
   or a dead page — a judgement that cannot be made at component scale.

## Review

### Verification performed

Rendered `designs/loop-visual-foundation.html` in Chrome via a local static
server; measured computed styles rather than reading CSS text, since several
claims (token resolution, theme derivation, tabular figures) are only decidable
after the cascade resolves.

- **Viewports:** 1680×1200 desktop, 400×900 mobile.
- **Screenshots:** intro, Graphite semantics+charts, Slate semantics+charts, Ink
  semantics+charts, Ink dialogue+dense rows, Graphite mobile.
- **Console:** clean. The single 404 is `/favicon.ico`, which the static server
  does not have and the file never references — not a defect.
- **JS render:** all three directions and six theme panels build; no errors.

**Contrast** computed independently for all six themes (WCAG 2.x, text 4.5:1,
graphical objects 3:1):

- All text roles pass on their own ground in all six themes, except
  `--color-text-tertiary` on `--color-background-sunken` in the three light
  themes (4.36–4.41:1, marginal fail) — tertiary is used for helper text, which
  is not essential content, but worth nudging.
- `--color-unmeasured` is 2.92–3.82:1 against base in all six. It is used as a
  hatch stroke and border on the unmeasured track, i.e. a graphical object, so
  3:1 is the applicable bar and only Graphite dark (3.06) and Slate dark (3.82)
  clear it. Ink dark is 3.50, the light themes 2.92–3.26. Nudge in D4.
- `--color-gridline` is 1.29–1.37:1 against raised. Intentional and correct —
  gridlines must recede below the data ink per `DESIGN-PROMPT.md` §5 — noted
  here only so a future audit does not "fix" it.
- Slate light primary-button label is 4.30:1 (`sunken` on `accent`), marginally
  under 4.5. Graphite 5.10, Ink 5.04.
- All 6 chart series clear 3:1 on raised in every theme (dark 6.99–9.50).

**Theme derivation is role-mapped, not inverted** — verified, since this is the
issue's primary criterion: the surface ramp orders
`sunken < base < raised < overlay` by luminance in all six themes, and the accent
hue drifts ≤4° dark→light (Graphite 226→222, Slate 188→189, Ink 39→41).

**Chart treatment on dark** — sparkline renders at exactly 120×28 as specified.
Regression is a muted orchid dashed stroke (`4px,3px`) with a square terminal
marker, not danger red: direction without alarm, as `DESIGN-PROMPT.md` §5 asks.

**Semantics (`DESIGN.md` §7)** — verified as rendered:

- *Unknown is not zero*: `.unmeasured-track` is a 135° hatch with a 1px border
  and an em-dash in the score column — not a zero-length bar.
- *No meaning by color alone*: the five markers differ redundantly by shape,
  border-style and fill (normal square/solid-filled, practice circle/hatched,
  partial square/dashed/empty, resumable square/accent-filled, ended
  circle/empty), so the classes survive greyscale.
- *Uncalibrated*: double left rule, "Uncalibrated · based on 0 real outcomes" at
  11px in `text-secondary` (not tertiary) — readable rather than skimmable, and
  not styled as a warning.
- *Severity*: neutral intensity ramp (0% / 7% / 14% text-primary over
  transparent) — magnitude, not danger. No red/amber/green ramp exists anywhere
  in the file.

**Forbidden components** — no confetti, streak, badge, XP, level, trophy or
congratulatory string in the markup or the rendered text. Grep and rendered
`innerText` both clean. `prefers-reduced-motion` pins the listening bars static
and neutralises spinner and skeleton animation.

**Report order (`DESIGN.md` §6)** — takeaway (16px/600) → model answer (15/25,
~68ch, left rule) → dimension scores (15px mono, tabular) → gap with a "Drill
this gap" exit. The compression is genuinely subordinate to the takeaway, and
every gap has an exit.

**Mobile (400px)** — density holds, the next-action hierarchy survives the
collapse, the score strip reflows to 2×2, and the focus room keeps the question
lit. The one regression is D3's hidden delta.

### Technical decisions and rationale

- **Graphite selected over Ink** on register: the brief's load-bearing
  instruction is that the shell reads cold, and amber is warm in exactly that
  slot. Ink remains the better long-form direction if the report screen later
  proves to need it, but the shell should not be chosen for the report.
- **D1 filed but not blocking.** Graphite's results surfaces are clean, so the
  Slate hue defect does not gate extraction. Filed because the constraint
  violation is real and should not be silently inherited if Slate is revisited.
- **D3 treated as a constraint defect, not a responsive nicety.** Hiding the
  delta on mobile removes the mechanism `DESIGN.md` §4 identifies as the
  product's whole claim, on the form factor most likely to be used daily.
- **Gridline contrast deliberately left failing** against a naive 3:1 read, per
  `DESIGN-PROMPT.md` §5's requirement that axis and gridlines recede below the
  data ink.

### Impact assessment

No application code changed yet. D4 replaces `src/app/globals.css` wholesale
(currently Next.js starter tokens) and touches `src/app/layout.tsx` for the
`data-theme` attribute. No dependency additions: Tailwind v4 is already present
and CSS-first, so tokens land in `@theme` with no new tooling — consistent with
`docs/adr/0008`'s "dependencies are added when something demands them".

### Discovered limitations

- The proof sheet is component-scale by construction and says so. It cannot
  settle the interview room's feel or dense-history legibility (open questions
  2–3); both need the screen passes.
- The export carries three directions and six palettes. Once Graphite is
  extracted, the unused four palettes are dead weight in the file — keep the
  export as the design record, but do not let them reach `globals.css`.
- Typeface availability was checked in-browser and all six families resolved,
  but that reflects local font installation, not production. D4 must self-host
  or declare real fallback stacks.

### Follow-ups

- Screen passes (dashboard, interview room, report) per `docs/adr/0013`, which
  is where open questions 2–3 get settled.
- Record the selected direction in `DESIGN.md` so later passes do not re-litigate
  it.
