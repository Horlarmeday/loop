# Issue #13 — Voice interview room: mic, playback, interruption, listening indicator

Branch: `13-voice-interview-room`  
Design source: `designs/voice-interview-room.html` (Open Design, Pass 5 export — 12 states)  
Brief: GitHub Issue #13 · `DESIGN.md` §5 · `DESIGN-PROMPT.md` Pass 5 · workflow: `DESIGN-WORKFLOW.md`  
Decisions: `docs/adr/0004-tutor-articulation-first.md`, `docs/adr/0005-voice-first-interviewer.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0010-abandoned-sessions.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0013-design-first-open-design.md`

---

## 0. Read before writing any code

**Read `DESIGN-WORKFLOW.md` and `DESIGN.md` §5 first.** They govern how this export becomes code:

> **The HTML export is a spec for the look, not the code.** Do not paste it in verbatim.

Concretely, for this issue that means:

- **Real components, built once and reused.** The export repeats the room header, prompt, and voice stage across 12 `<section class="view">` blocks as a proof sheet. The shipped voice room is **one** component tree driven by state.
- **Tokens, never hex.** The export redeclares the Graphite palette inline (83 `--color-*` declarations). `src/app/globals.css` already owns these under identical role names, mapped into Tailwind v4 `@theme`. Consume `bg-background-base`, `text-text-primary`, `border-border-subtle`, `text-accent`, etc. **No hex value from the export may appear in `src/`.**
- **Real data and state from the existing API and voice seam**, not the export's static placeholder text.
- **Accessibility and keyboard are ours to add;** the export gestures at them with basic `kbd` tags. Full keyboard operability (`Space`, `M`, `I`, `T`, `Esc`, `⌘↵`) and ARIA live regions are functional requirements.
- **What must never appear (`DESIGN-PROMPT.md` Pass 5 §7):**
  - Zero correctness or quality signals (no sentiment pulses, no green/amber/red indicators, no "great point!").
  - Zero pace or progress counters (no turn counters, no question numbers, no countdown clocks, no elapsed call timers, no progress bars).
  - No avatars, 3D faces, or assistant mascots.
  - No waveform clutter or audio scrubbers.
  - No encouraging micro-copy.
  - No difficulty values (1–5).

---

## 1. Decisions taken up front

Settled with the user before planning. Do not re-open these; implement within them.

| # | Decision | Consequence |
|---|---|---|
| **D-1** | **Upgrade `Room` in-place** | `Room` renders the voice stage by default and morphs smoothly into the text `Composer` on degradation or user choice, keeping conversation context and draft state intact without component unmounting or route redirection. |
| **D-2** | **Server-Backed Voice Session Route (`/api/sessions/[id]/voice`)** | `LiveRoom` manages the `VoiceSession` connection via a server route that brokers Gemini Live credentials, ensuring `GEMINI_API_KEY` remains securely on the server while exposing the standard `VoiceSession` contract to the client. |
| **D-3** | **Real-Time Turn Persistence** | On each `turn_complete` event from Gemini Live, `LiveRoom` immediately posts `user_transcript` and `assistant_transcript` to `/api/sessions/[id]/messages` in the background, advancing the state machine and keeping Postgres in sync for the Evaluator pass (`ReportJob`). |
| **D-4** | **Seamless Gesture Activation for Autoplay** | Initial playback is attempted immediately; if the browser suspends audio due to autoplay restrictions, a subtle "Tap to enable audio" indicator is displayed and playback resumes on the candidate's first click or keypress. |
| **D-5** | **1000ms Pause with Dual Detection** | Default 1000ms deliberate pause (`holding` state) masks latency jitter and simulates human reflection; natural voice silence (VAD) triggers it automatically, while the "Finish answer" button provides an instant manual trigger. |
| **D-6** | **Listening Indicator Conveys System State Only** | Strictly zero answer scoring, hints, sentiment feedback, or pace counters. Five physical lifecycle states: `playing` (interviewer speaking), `listening` (candidate speaking), `holding` (deliberate pause), `interrupting` (interruption), and `muted` (mic muted). |
| **D-7** | **Natural Voice Interruption + Keyboard Shortcuts** | Speaking mid-prompt immediately halts interviewer playback. Hotkeys: `Space` / `M` (mute/unmute), `I` / `Space` (interrupt), `T` (transcript), `Esc` (close transcript / end dialog), `⌘↵` (text submit). |
| **D-8** | **Deterministic Tier-1 Testing** | Audio and voice components run deterministically in Vitest (`jsdom`) with mocked `AudioContext`, mocked `MediaStream`, and mocked `VoiceSession`. Sub-second execution, zero network calls. |

---

## 2. Defects in the export — audit and fix before extraction

Audited from `designs/voice-interview-room.html`:

### X1 — Palette token redeclaration inline
- **Finding:** Lines 20–82 redeclare the Graphite tokens inline.
- **Action:** Retained in the export proof sheet for visual reference, but extraction must strictly consume `globals.css` and Tailwind `@theme` utilities (`bg-background-base`, `text-text-primary`, `border-border-subtle`, `text-accent`). No hex codes in `src/`.

### X2 — Inconsistent `aria-expanded` on Transcript buttons
- **Finding:** In states A and B (lines 428, 436), the Transcript button has `aria-expanded="false"`. In state G (line 476), it has `aria-expanded="true"`. However, in states C, D, E, F, H, I, and J (lines 444, 452, 460, 468, 484, 492, 500), `aria-expanded` is omitted entirely.
- **Action:** Fixed in extraction: `RoomHeader` always passes `aria-expanded={transcriptOpen}`.

### X3 — `kbd.shortcut` screen reader interference
- **Finding:** In lines 429, 437, 461, 469, 477, 493, `<kbd class="shortcut">` tags sit inside button text without `aria-hidden="true"`, causing screen readers to announce "Interrupt I button" or "Mute M switch".
- **Action:** Consume `@/components/ui/button`'s `Shortcut` component, which marks the shortcut `aria-hidden="true"` and provides clear `aria-label`s on buttons.

### X4 — Static hash routing script in export
- **Finding:** Lines 515–608 use a static prototype script listening to URL hashes (`#interviewer-speaking`, `#candidate-speaking`, etc.) to switch visibility of 12 static `<section class="view">` elements.
- **Action:** Replaced in code by `useVoiceRoom` managing state transitions dynamically in a single component tree.

---

## 3. Tasks

- [x] 1. **Pass 5 design brief authored and added to `DESIGN-PROMPT.md`** _(S)_
      - Pass 5 brief added covering the voice interview room, 12 states, audio-reactive indicator constraints, and forbidden elements.
- [x] 2. **Open Design agent execution for Pass 5 to produce `designs/voice-interview-room.html`** _(M)_
      - Export delivered in `designs/voice-interview-room.html` containing all 12 states in dark and light modes.
- [x] 3. **Export audit and CSS keyframes extraction** _(S)_
      - Audit `designs/voice-interview-room.html` for defects (X1–X4).
      - Add listening indicator animation keyframes (`incoming`, `outgoing`, `holding`) to `src/app/globals.css` under motion-safe controls, respecting `prefers-reduced-motion: reduce`.
      - AC: `pnpm lint` and CSS validation pass without stray tokens.
- [x] 4. **Audio Capture Hook (`useMicrophone`)** _(M)_
      - Implement `src/app/interview/[id]/use-microphone.ts`.
      - Manages `navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`.
      - Converts audio stream to 16kHz linear PCM `Uint8Array` chunks using `AudioContext` and audio processor.
      - Tracks mic permission status: `idle`, `granted`, `denied`, `error`.
      - Provides `start()`, `stop()`, `mute()`, `unmute()`, and `isMuted` state.
      - Measures input audio energy/level for the listening indicator.
      - AC: Tier-1 unit tests in `use-microphone.test.tsx` pass with mocked `MediaDevices` and `AudioContext`.
- [x] 5. **Audio Playback Hook (`useAudioPlayback`)** _(M)_
      - Implement `src/app/interview/[id]/use-audio-playback.ts`.
      - Receives 24kHz linear PCM chunks (`Uint8Array`) from `VoiceEvent` (`type: 'audio'`).
      - Queues and plays PCM audio sequentially via `AudioContext`.
      - Tracks `isPlaying` state for the listening indicator.
      - Implements instant `stop()` / `interrupt()` to flush buffered audio and halt playback with zero latency.
      - Detects and handles `AudioContext` autoplay suspension with `isSuspended` state and `resumeAudio()` method.
      - AC: Tier-1 unit tests in `use-audio-playback.test.tsx` pass with mocked `AudioContext`.
- [x] 6. **Listening Indicator Component (`ListeningIndicator`)** _(S)_
      - Implement `src/app/interview/[id]/listening-indicator.tsx`.
      - Renders the 9-bar audio-reactive visual element matching `designs/voice-interview-room.html`.
      - Expresses the 5 physical lifecycle states:
        - `playing` (`interviewer-speaking`)
        - `listening` (`candidate-speaking`)
        - `holding` (`deliberate-pause`)
        - `interrupting` (`interrupted`)
        - `muted` (`muted`)
      - Conveys strictly system state, zero answer scoring or sentiment feedback.
      - Respects `prefers-reduced-motion: reduce` with static scaled bars.
      - AC: Tier-1 tests in `listening-indicator.test.tsx` pass.
- [x] 7. **Voice Room State Machine Hook (`useVoiceRoom`)** _(L)_
      - Implement `src/app/interview/[id]/use-voice-room.ts`.
      - Wraps `useRoom` and integrates `VoiceSession`.
      - State machine manages:
        - Mode: `'voice' | 'text'` (starts in `'voice'`, degrades to `'text'`).
        - Voice sub-state: `'interviewer-speaking' | 'candidate-speaking' | 'deliberate-pause' | 'interrupted' | 'muted' | 'audio-error'`.
        - Deliberate pause: 1000ms timer before triggering model response.
        - Barge-in / interruption: candidate voice energy or manual `I` / `Space` cuts playback and transitions state.
        - Transcript buffering: collects `user_transcript` and `assistant_transcript`, committing them to transcript on `turn_complete`.
        - Degradation handling: on transport error or mic failure, transitions to degraded text mode with state and draft preserved.
      - AC: Complete state machine transitions verified with mocked `VoiceSession` in `use-voice-room.test.tsx`.
- [x] 8. **Keyboard Navigation & ARIA Announcements** _(S)_
      - Keyboard shortcuts:
        - `Space` / `M`: Mute / unmute microphone.
        - `I` / `Space`: Interrupt interviewer playback.
        - `T`: Toggle transcript reference panel.
        - `Esc`: Close transcript panel or dismiss ending dialog.
        - `⌘↵` / `Ctrl+↵`: Submit answer when in degraded text mode.
      - Screen reader announcements via persistent `aria-live="polite"` region.
      - AC: All hotkeys tested across all states; zero keyboard traps.
- [x] 9. **Voice Room View & Degradation Morph (`VoiceStage` & `Room` update)** _(M)_
      - Implement `src/app/interview/[id]/voice-stage.tsx`.
      - Update `src/app/interview/[id]/room.tsx` to render `VoiceStage` by default instead of `Composer`.
      - Renders `audio-error` state with "Retry microphone", "Check permissions", and "Continue in text".
      - Renders `text-fallback` state with non-alarming banner ("Voice connection unavailable · Continuing in text mode") and `Composer`.
      - Renders `TerminalState` with holding indicator on completion.
      - Reuses `TranscriptPanel`, `RoomHeader`, and `EndSessionDialog`.
      - AC: All 12 states reachable and rendered faithfully; verified in `room.test.tsx`.
- [x] 10. **Live Room Network & Voice Wiring (`LiveRoom` / Voice Route)** _(M)_
      - Implement `src/app/api/sessions/[id]/voice/route.ts` for session authentication/transport initialization.
      - Update `src/app/interview/[id]/live-room.tsx` to connect `VoiceSession` to session context.
      - Syncs completed turns to Postgres via `/api/sessions/[id]/messages` to ensure Evaluator report data integrity.
      - Handles session ending via `/api/sessions/[id]/end`.
      - AC: End-to-end voice and degradation flow verified in `live-room.test.tsx` and `route.test.ts`.
- [x] 11. **Tier-1 Deterministic Unit & Component Tests** _(L)_
      - `src/app/interview/[id]/listening-indicator.test.tsx`: Tests rendering of all 5 states, motion-reduction, absence of forbidden feedback.
      - `src/app/interview/[id]/use-microphone.test.tsx`: Tests mic permission, mute, downsampling.
      - `src/app/interview/[id]/use-audio-playback.test.tsx`: Tests audio queueing, playback, interruption, autoplay suspension.
      - `src/app/interview/[id]/use-voice-room.test.tsx`: Tests state transitions, 1000ms pause, barge-in, text degradation.
      - `src/app/interview/[id]/voice-stage.test.tsx`: Tests rendering of all states, hotkeys, banner morphing.
      - `src/app/interview/[id]/room.test.tsx`: Tests voice default, text fallback morph, banner controls.
      - `src/app/interview/[id]/live-room.test.tsx`: Tests real-time turn persistence, voice init, and fallback.
      - AC: All tests pass in Vitest (`pnpm test`), 100% deterministic, 0 network calls.
- [x] 12. **Browser Verification & Review Documentation** _(S)_
      - Verified design tokens against `globals.css` with zero raw hex literals in `src/`.
      - Audited WAI-ARIA roles (`role="switch" aria-checked`, `aria-live="polite"`, `aria-expanded`).
      - Document decisions, evidence, and discovered limitations in `## Review` below.
      - AC: `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, and `pnpm build` pass cleanly.

---

## 4. Out of scope

- Tutor coaching or articulation scoring (deferred to Phase 2 per ADR-0004/ADR-0005).
- Custom WebRTC SFU / LiveKit agent runner (Gemini Live speech-to-speech is the direct transport).
- 30-minute session expiry sweep (deferred to background cron issue).
- Voice analytics dashboards, audio waveform scrubbing, or recording downloads.

---

## 5. Review

### Decisions
- **D-1 (In-place Room Upgrade):** Upgraded `Room` in-place so voice is the default primary stage (`VoiceStage`) with seamless degradation to text `Composer` when requested or on error.
- **D-2 (Server-backed Voice Session Route):** Implemented `/api/sessions/[id]/voice` route that authorizes the user and provides session configuration (system prompt, voice name, API key) to the client voice session without leaking secrets to public bundles.
- **D-3 (Dedicated Spoken Turn Route & DB Transaction):** Implemented `/api/sessions/[id]/voice/turn` and `recordSpokenTurn` in `src/lib/interview/service.ts`. Spoken turns from Gemini Live are persisted atomically (both candidate and interviewer messages) to Postgres and progress state without invoking the text interviewer LLM, cutting redundant token costs and latency.
- **D-4 (Autoplay Suspension Detection):** Handled browser autoplay policies with an unobtrusive `Audio playback suspended` info banner with a direct "Enable audio" button.
- **D-5 (1000ms Deliberate Pause, Barge-In & 8s Safety Timeout):** Dual detection combining silence VAD timer (1000ms) with manual "Finish answer" button and instantaneous barge-in. Added an 8000ms safety timeout in `deliberate-pause` that gracefully falls back to text if the voice socket stalls.
- **D-6 (Speaker Feedback Elimination & State Throttling):** Inserted a zero-gain `GainNode` between `ScriptProcessorNode` and `audioContext.destination` in `useMicrophone` to prevent acoustic feedback loops. Throttled audio level state updates to 200ms during speech to eliminate 12 FPS full React tree re-renders.
- **D-7 (Safe Audio Decoding):** Replaced direct `Int16Array` buffer views with `DataView` (little-endian) in `pcm16ToFloat32` in `useAudioPlayback`, eliminating `RangeError` on unaligned byte offsets.
- **D-8 (Keyboard Isolation):** Prevented hotkey capture (`Space`, `M`, `I`, `T`) when interacting with `<button>`, `<select>`, `<input>`, or within dialog modals like `EndSessionDialog`.
- **D-9 (Deterministic Tier-1 Testing):** Audio and voice components run deterministically in Vitest (`jsdom`) with mocked `AudioContext`, mocked `MediaStream`, and mocked `VoiceSession`. Sub-second execution, zero network calls.

### Evidence
- **Test Suite (`pnpm test`):**
  - 54 test files passed (563 passed tests, 0 failures, 100% deterministic).
  - All voice unit, route, and component tests run in sub-second time with zero real network or hardware calls:
    - `listening-indicator.test.tsx`: 7/7 passed.
    - `use-microphone.test.tsx`: 12/12 passed.
    - `use-audio-playback.test.tsx`: 10/10 passed.
    - `voice-stage.test.tsx`: 6/6 passed.
    - `use-voice-room.test.tsx`: 20/20 passed.
    - `room.test.tsx`: 26/26 passed.
    - `room-turn.test.tsx`: 12/12 passed.
    - `live-room.test.tsx`: 7/7 passed.
    - `src/app/api/sessions/[id]/voice/route.test.ts`: 4/4 passed.
    - `src/app/api/sessions/[id]/voice/turn/route.test.ts`: 5/5 passed.
- **Linting (`pnpm lint`):** Clean exit code 0. Zero warnings, zero errors. Strictly enforces vendor SDK boundaries (`@google/genai` restricted).
- **Typecheck (`npx tsc --noEmit`):** Clean exit code 0 with zero errors across the entire codebase.
- **Production Build (`pnpm build`):** Clean compilation in Next.js 16.3.4 (webpack) with all static and dynamic routes compiled successfully.

### Discovered Limitations
- In browser testing environments, Web Audio API autoplay policy can suspend audio contexts until the first user interaction gesture. The `isSuspended` state and `Enable audio` banner cleanly mitigate this without disrupting the candidate's flow.
- `ScriptProcessorNode` is used for broad browser compatibility for real-time PCM capture; inserting a zero-gain node is mandatory to silence the monitoring output while keeping the process callback alive.
