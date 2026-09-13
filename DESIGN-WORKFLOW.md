# Design → Code Workflow (Client)

How a client screen goes from the design brief to shipped code. Follow this per client stage so
the design system stays coherent and the exported design never bypasses the app's architecture or
its functional requirements.

```
DESIGN.md ─▶ DESIGN-PROMPT.md ─▶ design agent ─▶ loop-visual-foundation.html ─▶ per-screen HTML ─▶ coding agent ─▶ shipped screen
(intent: screens,   (the per-pass    (visual design)   (frozen look: tokens,        export          (translate to      (real code)
 states, semantics)  brief)                             type scale, component       (look/structure   stack + behaviour,
                                                        look — one file)             reference)       reconcile w/ criteria)
```

The **design agent** is any tool that fills the visual-design role — Claude Design, Open Design, or
another. See `DESIGN-PROMPT.md` for the per-pass prompts that drive it. The method lives in the first file and governs both.

`designs/loop-visual-foundation.html` is the hinge: the design agent authors it **once** from the
brief, and every per-screen export afterward is drawn to match it. It is the frozen answer to the
theming constraint and its deliverable, the token split, type/spacing scale, and
each shared component's _look_. A scaffold already exists there with the required section shape;
the design agent fills the values, it does not restructure the file.

## Roles — who owns what

- **`DESIGN.md` is the source of truth for intent** — screens, states, theming
  constraint, component inventory, device matrix. Feed it (plus the relevant `CONTEXT.md` /
  ADR context) to the design agent. It sits above `tasks/` in the documentation hierarchy, so a
  decision recorded there is not re-litigated by a later screen pass.
- **`designs/loop-visual-foundation.html` is the source of truth for look** — the frozen token split,
  type/spacing scale, and each shared component's visual spec. The design agent authors it first,
  from the brief; thereafter it constrains every screen. When a per-screen export and this file
  disagree on a colour, type, or component look, **this file wins.**
- **The design agent owns the _visual_ design** — layout, hierarchy, the look and feel, and the
  semantic token system proven in dark and light. It produces
  `designs/loop-visual-foundation.html` once, then a per-screen HTML export for each screen.
  Those exports are a **visual + structural reference**, not the code we ship.
- **The coding agent owns the _implementation_** — translating the foundation export into the
  token + component code and each screen export into a screen, wiring data and behaviour, and
  reconciling the visual with the acceptance criteria.

## The rule that keeps this sane

**The HTML export is a spec for the look, not the code.** The coding agent does **not** paste it in
verbatim. It re-expresses the design as:

- **Real components** from the shared inventory — built once, reused. A screen
  composes existing components; it does not re-mint one-off markup. A proof-sheet export repeats
  the same header, input and panel markup once per state; the shipped screen is **one** component
  tree driven by state. On what belongs in the inventory, see below.
- **The design tokens** — Tailwind v4 utilities resolving to the role names in
  `src/app/globals.css`, where private `--graphite-*` values are mapped through `@theme inline` to
  public keys (`--color-background-raised`, `--color-text-secondary`, `--color-accent`). Never a
  hard-coded hex value from the export, and never a new local token: a screen that genuinely needs
  something the system lacks adds it in the foundation's idiom and says so in the task file.
- **Real data + state** — `fetch` against the Next.js route handlers in `src/app/api/`, not the
  export's static placeholder content. No data-fetching library is installed, and one is added
  only when something names a need for it — [[adr-0008]] cut Redis on exactly that reasoning
  ("we will need a cache" is an unjustified dependency).
- **Accessibility + keyboard** — the export won't encode tab order, focus management, or ARIA;
  the coding agent adds them. Keyboard operability is a _functional requirement_, not polish.

## The per-screen loop

Once the foundation exists, each screen repeats the same five steps.

1. **Write the pass brief.** Add a numbered `Pass N — <screen>` section to
   `DESIGN-PROMPT.md`, in the shape of the existing passes: what to design, why the screen is
   hard, the composition decisions already settled, **what must never appear**, the states to
   deliver, accessibility, output constraints, and how it will be judged. The forbidden list is
   the part a generic design agent gets wrong, so it is worth more than the aesthetic direction.
2. **Run it through the design agent.** Output lands in `designs/<screen>.html` as one page
   containing every state, labelled, dark and light — the same acceptance-artifact shape as the
   foundation's proof sheet, so the set can be judged together.
3. **Review the export before extraction.** Read it, render it, and fix defects _in the export_
   rather than inheriting them. Record each one in the task file. Generated exports carry real
   bugs — stray selectors, broken `for`/`id` pairings, redeclared tokens — and every one of them
   otherwise ships.
4. **Extract to code**, under the rule above: real components, real tokens, real data, real
   accessibility. Backend gaps surface here — a delivered state with no producer is a backend
   task, not a reason to fake the state.
5. **Judge the result in a browser**, at full viewport, both themes, desktop and ~400px. A screen
   is not done because its tests pass.

## When something enters the shared inventory

The foundation specifies far more components than the first screen consumes. Building all of them
before the first screen means designing APIs against zero real consumers, which is how the wrong
seams get set in concrete. Building none of them means re-minting markup per screen, which is what
the rule above forbids. The split:

**Build before the screen** when the component is either (a) used repeatedly across the screen
_and_ certain to be needed by later ones — buttons, inputs — or (b) a component whose whole value
is preventing a defect class: focus-trapped dialogs, and a field that pairs label to control
structurally so an unpaired label is not expressible. These are worth the up-front API guess
because the guess is cheap and the failure is expensive.

**Extract on second use** for everything else. A header, a banner, a status marker or a terminal
state is spec'd in the foundation but has exactly one consumer until a second screen exists. Build
it inside the screen, and lift it into the inventory when the second consumer arrives and the seam
is visible rather than imagined.

**Never speculative.** A component that no shipped screen consumes does not belong in the
inventory, however completely the foundation specifies it.

## What goes back to the design agent

Re-run a pass — do not hand-patch the export — when the _look_ is wrong: spacing, hierarchy,
type, colour, or a state that was never designed. Hand-patching accumulates a second, undocumented
design system inside `designs/`.

Fix in code, not in design, when the _behaviour_ is wrong: state handling, data, timing, focus
order, error recovery. The export has no opinion about these and never will.

When a per-screen export and the foundation disagree on a colour, type, or component look, the
foundation wins. If a screen genuinely needs something the system lacks, add it **in the system's
idiom** and say so explicitly in the task file — never as a one-off local value.

## Definition of done for a screen

- Built from real components and foundation tokens; **no hex value from the export in `src/`**
- Every delivered state reachable and observed in a browser, both themes, desktop and ~400px
- Nothing forbidden by the pass brief is present — absent, not merely styled down
- Keyboard-operable end to end, with a visible focus ring on every control
- Zero console errors and zero label-association issues
- Contrast measured on borderline surfaces rather than assumed
- The task file's Review section records decisions, deviations, and testing evidence
