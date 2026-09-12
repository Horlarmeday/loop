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

### D1 — Remove the approval-coded hue from results surfaces (Slate) · RESOLVED BY DELETION

Slate's `--color-series-2` was hue **84° (dark) / 82° (light)** — a lime/olive —
rendering on the "Trade-offs" dimension bar and the proficiency distribution.
`DESIGN-PROMPT.md` §7 forbids green-means-well-done on results surfaces; a 5/10
in yellow-green reads as approval. Graphite and Ink used teal (166–171°) in the
same slot.

- [x] Resolved by deleting Slate from the export rather than retuning it —
      Graphite is final, so the palette had no remaining consumer

Acceptance met: the only surviving direction is Graphite, whose `series-2` is
teal (169° dark / 171° light). No series hue in 60–150° appears on any results
surface in the export.

*Retuning was the alternative and was rejected as wasted work on a palette
nothing would consume. If Slate is ever revived, this defect returns with it and
must be fixed before use.*

### D2 — Fix the undefined `var(--accent)` token · trivial effort

`designs/loop-visual-foundation.html:30` — `.marker.resumable::before` sets
`border-color:var(--accent)`, but the token is `--color-accent` everywhere else.
It resolves to nothing and falls back to inherited `rgb(183,188,197)`
(text-secondary) instead of the accent.

Resumable vs. ended is one of the four states `DESIGN.md` §7 requires to be
"obvious without explanation", so the defect sits on a load-bearing element.

- [x] Change `var(--accent)` to `var(--color-accent)`
- [x] Confirm computed `border-color` equals the accent in all three directions,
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

- [x] Add `font-variant-numeric:tabular-nums` to `.delta`
- [x] Keep the delta visible under 680px; drop or truncate a lower-value column
      instead (candidate: `.session-sub` duration)

Acceptance: delta renders with tabular figures at every breakpoint, and a
regressing session still shows its drop at 400px width.

### D4 — Lift the chosen palette out of demo scope · medium effort

Only `:root` (Graphite dark) and `:root[data-theme="light"]` are extractable. The
other five palettes are scoped to `.theme[data-direction="…"][data-theme="…"]`,
which is proof-sheet scaffolding. `src/app/globals.css` still contains the
Next.js starter tokens (`--background:#ffffff`, `font-family:Arial`), so this is
a replacement rather than a merge.

- [x] Lift Graphite dark to `:root`, Graphite light to `:root[data-theme="light"]`
      plus the `prefers-color-scheme` default
- [x] Replace the starter tokens in `src/app/globals.css`
- [x] Map semantic roles into a Tailwind v4 `@theme` block (role names, not
      literals: `--color-background-raised`, never `--color-gray-800`)
- [x] Wire the font variables on `<html>` in `src/app/layout.tsx`; `data-theme`
      is read from the root element and defaults to system via
      `prefers-color-scheme` (no toggle UI — that is behaviour, not tokens)
- [x] Nudge `--color-unmeasured` to clear 3:1 against **both** base and raised
      in both themes (decided — see Decisions)
- [x] Declare the Geist / Geist Mono faces with real fallback stacks — via
      `next/font/google` (decided), which adds no dependency: `Geist` and
      `Geist_Mono` are in the bundled Google font manifest, verified by
      typechecking the import against the project's own tsconfig
- [x] Delete `--color-positive-delta` from all themes (decided — see Decisions)

Acceptance: a component can consume `var(--color-background-raised)` and
`text-…` Tailwind utilities with no `.theme[data-direction]` wrapper, and the
light toggle works via `data-theme` alone.

### D5 — Label pairing · CARRIED FORWARD, out of scope for issue 2

The export's inputs have no `for`/`id` label pairing (labels are siblings).
Chrome reported "No label associated with a form field" ×36 across the original
three directions, now ×12 after pruning to Graphite. The toggles are correctly
`role="switch"` buttons and were never part of that count.

Removed from this issue rather than fixed here: the proof sheet is a design
record, not shipped markup, and the Next.js form primitives will be written
fresh. Fixing the export would be work that nothing consumes.

**Carried requirement for the slice that builds form primitives:** every label
paired with its control via `for`/`id` or by wrapping, and zero "no label
associated" console issues on any screen built from them. Keyboard-first means
the focus ring and the label association are both first-class, not cleanup.

### Housekeeping

- [x] Remove the byte-identical duplicate of the design export at the repo root
      (kept `designs/loop-visual-foundation.html`)

## Decisions

**`--color-positive-delta` is deleted, not kept.** It was declared in all six
themes and referenced nowhere; only `.delta.down` is styled. An improving score
needs no special colour — the number rising is the signal — so improvement reads
in `text-secondary` like any other number, and only decline gets its own ink.

Rationale: this is the most honest reading of `DESIGN.md` §4, and it removes the
affordance rather than leaving it available, which is how the issue treats every
forbidden component — absent, not merely unused. Keeping it and styling a
`.delta.up` case would re-introduce a good/bad colour pair on a results surface,
which §7 warns against even with desaturated hues.

Applied in D4.

**`--color-unmeasured` is nudged, not accepted as-is.** Dark `#59606b` → `#6b7280`,
light `#8b929d` → `#787f8a`, at all six declaration sites (three in the export,
three in `globals.css`).

The original audit measured only against `--color-background-base` and found
3.06:1 dark / 2.95:1 light. Re-measuring during the fix showed the token also
fails against `--color-background-raised`, where the unmeasured track actually
sits inside panels: 2.86:1 dark and 3.14:1 light. Both grounds now clear 3:1 with
margin — dark 4.02 base / 3.75 raised, light 3.80 base / 4.04 raised — while
staying desaturated (16.4% / 13.0%) and well below `--color-text-tertiary`
(6.22 / 4.64) so it cannot be mistaken for readable text.

Rationale: this token carries [[adr-0002]]'s central claim that unknown is not
zero, so it is the one most worth getting right while the system itself is the
thing under work. Chosen over accepting the ratio on the grounds that the hatch
also has a border and an adjacent em-dash — true, but that argument justifies a
failing value rather than fixing it.

*Known adjacency:* unmeasured now sits close to `--color-text-disabled` in
luminance (1.16:1 dark, 1.51:1 light). Acceptable because the two never appear on
the same element and unmeasured always carries hatch texture plus an em-dash, but
it is a real constraint on any future use of either token as a flat fill.

## Open questions

1. **Session-class legibility at real density.** The three classes are proven in
   a 3-row list. `DESIGN.md` §7 claims legibility "at a glance"; stress-test at
   ~20 mixed rows during the history-screen pass.
2. **Interview room at full-screen scale.** `.focus-room` is proven at 136px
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

### D2 / D3 pass — verification evidence

Applied D2, D3 and the D4 token deletion to `designs/loop-visual-foundation.html`
(10 insertions, 10 deletions). Re-rendered in Chrome and confirmed by computed
style, not by reading CSS.

**D2 — resumable marker border.** Computed `::before` `border-color` now equals
`--color-accent` in all six direction/theme pairs: graphite dark
`rgb(120,152,255)`, graphite light `rgb(49,95,204)`, slate dark
`rgb(85,191,208)`, slate light `rgb(8,123,143)`, ink dark `rgb(208,167,93)`, ink
light `rgb(129,95,22)` — each matching its theme's accent exactly.

**D3a — tabular figures.** `.delta` computes `tabular-nums` in all three
directions, matching `.session-score` and `.concept-row output`.

**D3b — delta visible on mobile.** The `@media(max-width:680px)` rule now hides
`.session-sub` (the duration) instead of `.delta`, keeping four columns
(`278px 68px 56px 20px` at 500px width). Verified at narrow width: delta renders
`↓ 0.4` with its glyph, `.session-sub` computes `display:none`, and the document
does not scroll horizontally (`scrollWidth === clientWidth === 500`, no
offending elements). Confirmed visually in a screenshot of the dense list —
the row reads `Caching and consistency · NORMAL · ↓ 0.4 · ›`.

**No desktop regression.** At 1680px the mobile rule is inactive and
`.session-row` computes `573px 80px 74px 24px` (the original
`1fr 80px 74px 24px`) identically in all three directions, with the duration
sub-line restored and no overflow.

**D4 (token deletion).** `--color-positive-delta` is gone from all seven
declaration sites — `:root` plus the six direction/theme blocks — and resolves to
empty in every scope. `--color-negative-delta` is intact and still inked on
`.delta.down::before` (`rgb(192,166,176)` in graphite dark). The `↓` glyph
renders, so direction survives without the colour, which is what makes the
deletion safe.

**Console.** No new messages. The only entries remain the 36 pre-existing
label-association issues already filed as D5.

### Direction recorded and export pruned

`DESIGN.md` §3 now names Graphite / Cobalt as the selected direction, with the
reason (the shell must read cold; cobalt reads as a data hue) and a pointer here
for the rejected alternatives. `DESIGN.md` sits above `tasks/` in the
documentation hierarchy, so the selection had to live there or the next screen
pass would re-litigate it.

Slate and Ink were then deleted from the export: two entries from the
`directions` array, their four CSS theme blocks, two nav links, and the
per-direction `ratios` ternary (now a plain dark/light conditional, since `id` no
longer varies). Three intro strings asserted three directions and were false
after the prune — the `h1` ("Three instruments"), "Each direction now answers…"
and "prove that each direction can carry…" — all corrected.

Re-verified after pruning: one `.direction` section, two theme panels, nav shows
only Graphite, `theme-note` renders Graphite's own ratios (6.22:1 dark, 4.64:1
light). Tokens resolve in both panels (`#0c0d0f`/`#7898ff` dark,
`#f7f8fa`/`#315fcc` light), Geist intact, `--color-positive-delta` still absent.
The D2/D3 fixes survived: resumable border `rgb(120,152,255)`, `.delta`
`tabular-nums` with its `↓` glyph, desktop grid `573px 80px 74px 24px`. No
stale copy, no horizontal overflow, no JS errors.

Label-association issues fell from 36 to 12, which is the expected
three-directions-to-one reduction rather than a fix — D5 is still open.

### D4 extraction — verification evidence

Tokens now live in `src/app/globals.css`, replacing the Next.js starter set
(`--background:#ffffff`, `font-family:Arial`). Fonts come from
`next/font/google` (`Geist`, `Geist_Mono`) wired in `src/app/layout.tsx` — no
new dependency: both are in Next's bundled Google font manifest, confirmed by
typechecking the import against the project's own tsconfig before writing any
code.

**Two failures found and fixed by measuring rather than assuming.**

*First:* the `@theme inline` block was written self-referentially
(`--color-background-base: var(--color-background-base)`), which is circular and
silently emits nothing. Palette values now live on private `--graphite-*` names
and `@theme` maps the public Tailwind keys to those. A `! ` note in the file
records this, since the failure is invisible at the call site.

*Second:* after that fix every utility still computed as unset. The cause was
not the theme block — the served stylesheet did contain
`--color-background-base: var(--graphite-bg-base)` — but that the probe classes
existed only in runtime-injected DOM, so Tailwind's source scanning never saw
them and emitted no rules. The real test required classes present in scanned
source.

**Verified by computed style on real elements** (`src/app/page.tsx` now uses the
tokens, replacing its hardcoded `fontFamily:'monospace'` and inline padding):

| Target | Dark | Light |
|---|---|---|
| `bg-background-raised` | `rgb(20,22,26)` | `rgb(255,255,255)` |
| `text-text-secondary` | `rgb(183,188,197)` | `rgb(78,85,96)` |
| `border-border-strong` | `rgb(82,88,101)` | `rgb(139,146,157)` |
| `rounded-panel` | `6px` | `6px` |
| `bg-accent` / `text-background-sunken` | `rgb(120,152,255)` on `rgb(8,9,11)` | `rgb(49,95,204)` |
| `body` background | `rgb(12,13,15)` | `rgb(247,248,250)` |

`font-mono` resolves to `"Geist Mono", "Geist Mono Fallback", ui-monospace` and
`document.fonts.check('13px "Geist Mono"')` is true; `body` resolves to Geist.
The light theme was exercised by setting `data-theme="light"` on the root and
restored to system default afterwards. The served stylesheet contains every
utility used (`.bg-background-raised`, `.text-text-secondary`, `.rounded-panel`,
`.font-mono`, `.bg-accent`, `.border-border-strong`,
`.text-background-sunken`).

`pnpm build` compiles and typechecks clean, `pnpm lint` is clean, Prettier is
clean, and the page logs nothing to the console.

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
  1–2); both need the screen passes.
- The export carries three directions and six palettes. Once Graphite is
  extracted, the unused four palettes are dead weight in the file — keep the
  export as the design record, but do not let them reach `globals.css`.
- Typeface availability was checked in-browser and all six families resolved,
  but that reflects local font installation, not production. D4 must self-host
  or declare real fallback stacks.

### Follow-ups

- Screen passes (dashboard, interview room, report) per `docs/adr/0013`, which
  is where open questions 1–2 get settled.
- Record the selected direction in `DESIGN.md` so later passes do not re-litigate
  it.
