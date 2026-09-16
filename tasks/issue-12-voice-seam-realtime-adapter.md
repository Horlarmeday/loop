# Issue #12 — Voice seam + realtime provider adapter

Branch: `12-voice-seam`  
Brief: GitHub Issue #12 · decisions: `docs/adr/0004-tutor-articulation-first.md`, `docs/adr/0005-voice-first-interviewer.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0008-no-job-runner-phase-1.md`, `docs/adr/0011-two-tier-testing.md`

---

## Decisions taken up front

Settled with the user before planning. Do not re-open these during implementation.

- **D-1 — Realtime speech-to-speech over stitched pipeline ([[adr-0005]], [[adr-0007]]):**
  The interviewer voice path connects directly to Gemini Live API (`ai.live.connect` in `@google/genai`), providing native bidirectional speech-to-speech rather than a cascaded STT → LLM → TTS pipeline. The model defaults to `gemini-3.8-live` (the flagship low-latency Gemini Live model), overrideable via `process.env.GEMINI_LIVE_MODEL`. Default synthesized voice is `'Puck'`.
- **D-2 — The Voice Seam (`VoiceSession` & `VoiceEvent`):**
  Strictly implements the seam specified in Issue #12:
  ```ts
  export type VoiceEvent =
    | { type: 'user_transcript'; text: string; final: boolean }
    | { type: 'assistant_transcript'; text: string }
    | { type: 'audio'; chunk: Uint8Array }
    | { type: 'interrupted' }
    | { type: 'turn_complete' }
    | { type: 'error'; message: string };

  export interface VoiceSession {
    connect(config: VoiceSessionConfig): Promise<void>;
    sendAudio(chunk: Uint8Array): void;
    sendText(text: string): void; // text-mode fallback over the same transport
    interrupt(): void;
    close(): Promise<void>;
    getMetrics(): VoiceSessionMetrics;
  }
  ```
- **D-3 — Persona unchanged over voice seam ([[adr-0004]], [[adr-0007]]):**
  The interviewer persona from Issue #5 (`assembleInterviewerPrompt` in `src/lib/interview/prompt.ts`) provides the exact system instructions for voice sessions: one question at a time, neutral tone, zero hints/confirmation, no solutions, redirecting candidate questions with *"I'd like to hear your thinking on that"*.
- **D-4 — Seamless internal degradation without dropping sessions (confirmed):**
  On mid-session provider error or transport disconnect, `VoiceSession` transitions to a degraded state internally rather than throwing or dropping the session. `sendText()` seamlessly falls back to `getModel('interviewer')` (HTTP text model) using the identical persona and dialogue history, emitting `assistant_transcript` and `turn_complete` events without dropping the session. Verified by a deliberate kill-switch test.
- **D-5 — Mic-to-first-audio latency logging & telemetry ([[adr-0005]]):**
  Measures time from candidate audio dispatch to receipt of the first assistant audio chunk on every turn. Logs per-turn latency and running p50 via `console.info` (target: p50 < 1.2s), and exposes `getMetrics(): VoiceSessionMetrics` (`turnLatenciesMs`, `p50LatencyMs`, `turnCount`, `degradedToText`).
- **D-6 — Vendor SDK lint boundary preservation (`src/lib/voice/`):**
  Dedicated `src/lib/voice/` module with `src/lib/voice/providers/gemini.ts`. `eslint.config.mjs` allows vendor SDK imports inside `src/lib/voice/providers/**` and `src/lib/model/providers/**`. All external callers import solely from `@/lib/voice`.
- **D-7 — Deterministic Tier-1 testing ([[adr-0011]]):**
  All unit tests in `src/lib/voice/**/*.test.ts` run deterministically in Vitest by mocking `@google/genai`, with zero network calls and sub-second execution. Live verification is isolated in a separate verification script (`scripts/verify-voice.ts`).

---

## Tasks

- [x] 1. ESLint vendor SDK boundary configuration (`eslint.config.mjs`):
      - Update `eslint.config.mjs` to allow vendor SDK imports in `src/lib/voice/providers/**` in addition to `src/lib/model/providers/**`.
      - Update restriction error message to reference `@/lib/voice` and `@/lib/model`.
      - AC: `pnpm lint` passes cleanly, and importing `@google/genai` in `src/lib/voice/index.ts` fails lint. _(S)_
- [x] 2. Voice seam type definitions (`src/lib/voice/types.ts`):
      - Implement `VoiceEvent`, `VoiceSessionConfig`, `VoiceSession`, `VoiceSessionMetrics`, and error types.
      - AC: Strictly matches the seam signature from Issue #12 plus `getMetrics()`. _(S)_
- [x] 3. Interviewer persona wiring (`src/lib/voice/persona.ts`):
      - Integrate `assembleInterviewerPrompt` from `src/lib/interview/prompt.ts` to produce `VoiceSessionConfig.systemPrompt`.
      - Verify style guidance, focal points, scenario context, and redirect rules are passed bit-for-bit unchanged.
      - AC: Persona and rules are identical between text and voice modes. _(S)_
- [x] 4. Gemini Live realtime provider adapter (`src/lib/voice/providers/gemini.ts`):
      - Implement `GeminiLiveVoiceSession` implementing `VoiceSession`.
      - Connect to `@google/genai` `ai.live.connect` with audio modality, system instructions, voice `'Puck'` (default), and model `gemini-3.8-live` (overrideable via `GEMINI_LIVE_MODEL`).
      - Map live server events to `VoiceEvent` (`audio`, `assistant_transcript`, `user_transcript`, `interrupted`, `turn_complete`, `error`).
      - Implement `sendAudio(chunk)` sending 16kHz/24kHz PCM chunks via `realtimeInput`.
      - Implement `sendText(text)` sending text turns via `sendClientContent`.
      - Implement `interrupt()` to stop ongoing model generation.
      - Implement `close()` for clean WebSocket closure.
      - Implement latency tracking: measure mic-to-first-audio response time on each turn, compute running p50, and log per session.
      - Implement mid-session error recovery / degradation: on transport failure or provider error, degrade internally to text fallback via `getModel('interviewer')` without session loss.
      - Expose deliberate kill-switch mechanism for testing degradation (`simulateProviderError()`).
      - AC: Fully conforms to `VoiceSession` contract with latency logging and error degradation. _(L)_
- [x] 5. Voice module facade & factory (`src/lib/voice/index.ts`):
      - Export `createVoiceSession(provider?, options?)` factory.
      - Re-export types from `types.ts` and persona helper from `persona.ts`.
      - AC: Callers outside `src/lib/voice/providers` import only from `@/lib/voice`. _(S)_
- [x] 6. Tier-1 unit tests for Gemini Live voice adapter (`src/lib/voice/providers/gemini.test.ts`):
      - Mock `@google/genai` `ai.live.connect` with simulated WebSocket and server messages.
      - Test connection lifecycle, voice config, and system prompt setup.
      - Test audio streaming in (`sendAudio`) and out (`{ type: 'audio', chunk }`).
      - Test text fallback over same transport (`sendText`).
      - Test interruption handling (`interrupted` event and `interrupt()`).
      - Test mic-to-first-audio latency logging and running p50 calculation.
      - Test deliberate kill-switch: simulate mid-session error / disconnect, assert session degrades to text over the same persona without dropping the session.
      - AC: 100% deterministic, zero network calls, sub-second execution. _(M)_
- [x] 7. Tier-1 unit tests for voice seam facade and persona wiring (`src/lib/voice/index.test.ts`):
      - Test factory routing and default provider selection.
      - Test persona assembly parity with Issue #5 prompt.
      - Test that importing vendor SDKs outside providers is blocked.
      - AC: All Tier-1 assertions pass. _(S)_
- [x] 8. Live verification script (`scripts/verify-voice.ts`):
      - Script runnable via `jiti` to test Gemini Live API with real `GEMINI_API_KEY`.
      - Verifies live session connect, audio exchange, text fallback, and latency logging.
      - AC: Demonstrates working speech-to-speech session against real Gemini Live API. _(M)_
- [x] 9. Full suite verification & Review:
      - Run `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm build`.
      - Fill out `## Review` section with architectural details, testing evidence, and verified latency. _(S)_

---

## Out of scope

- Voice interview room UI (handled in the next slice / Issue #6 voice extension).
- Abandonment detection and 3-minute voice resumption window (scheduled for a later slice per PRD).
- LiveKit agent runner or WebRTC SFU infrastructure (deferred unless Gemini Live proves unviable).
- Voice cost caps and tier downgrades.

---

## Review

### 1. Architectural Decisions & Implementation Details

- **Voice Seam Contract (`src/lib/voice/types.ts`):**
  - Implements the exact `VoiceEvent` and `VoiceSession` interfaces specified in Issue #12.
  - Event types cover `user_transcript`, `assistant_transcript`, `audio` (Uint8Array PCM chunks), `interrupted`, `turn_complete`, and `error`.
  - Core session lifecycle methods: `connect(config)`, `sendAudio(chunk)`, `sendText(text)`, `interrupt()`, `close()`, and `getMetrics()`.
  - Added typed `VoiceSessionError` with specific error codes (`NOT_CONNECTED`, `ALREADY_CONNECTED`, `PROVIDER_ERROR`, `CLOSED`).

- **Gemini Live Realtime Speech-to-Speech Adapter (`src/lib/voice/providers/gemini.ts`):**
  - Connects natively to Gemini Multimodal Live API using `ai.live.connect` from `@google/genai` over WebSockets.
  - Configures model (defaults to `gemini-3.8-live`, overrideable via `GEMINI_LIVE_MODEL`), synthesized voice (defaults to `Puck`), and `Modality.AUDIO`.
  - Outbound audio: `sendAudio(chunk)` converts raw PCM `Uint8Array` to base64 and streams via `session.sendRealtimeInput` (`audio/pcm;rate=16000`).
  - Inbound audio: parses `serverContent.modelTurn.parts` containing base64 audio and emits `{ type: 'audio', chunk }` as `Uint8Array`.
  - Outbound text: `sendText(text)` sends turns via `session.sendClientContent` over the same active WebSocket connection.
  - Interruption handling: `interrupt()` signals generation halt, and server `interrupted: true` messages dispatch `{ type: 'interrupted' }`.

- **Interviewer Persona Invariant (`src/lib/voice/persona.ts`):**
  - Directly consumes `assembleInterviewerPrompt` from `src/lib/interview/prompt.ts` (Issue #5), preserving cache-stable prefix ordering.
  - Passes system instructions bit-for-bit unchanged into `ai.live.connect`'s `systemInstruction`: strict one-question rules, zero mid-session correctness confirmation, no teaching/hints, redirecting candidate inquiries (*"I'd like to hear your thinking on that"*), and scenario focal points.

- **Seamless Graceful Degradation & Kill-Switch Test ([[adr-0005]]):**
  - When the realtime WebSocket encounters a network drop or provider error mid-session, `GeminiLiveVoiceSession` transitions to a degraded state (`degraded = true`) rather than throwing or terminating the session.
  - `sendText(text)` automatically falls back to `getModel('interviewer')` (HTTP text model) using the exact same conversation history and persona, emitting `assistant_transcript` and `turn_complete` events without session loss.
  - Verified by a deliberate kill-switch test (`simulateProviderError()`) asserting that a candidate answer continues to receive structured interviewer responses.

- **Mic-to-First-Audio Latency Tracking & Telemetry ([[adr-0005]]):**
  - Measures elapsed time from candidate audio dispatch (`sendAudio`) to receipt of the first assistant audio chunk on every turn.
  - Computes running p50 median across turns and logs structured telemetry per session:
    `[VoiceSession <id>] Mic-to-first-audio latency: 800ms (p50: 800ms, turn: 1, target: <1200ms)`.
  - Exposes `getMetrics(): VoiceSessionMetrics` for programmatic inspection.

- **Vendor SDK Lint Boundary Enforcement (`eslint.config.mjs`):**
  - Updated ESLint configuration to permit vendor SDK imports only in `src/lib/model/providers/**` and `src/lib/voice/providers/**`.
  - Verified that attempting to import `@google/genai` inside `src/lib/voice/index.ts` triggers an immediate lint failure with a descriptive error.

### 2. Verification Evidence

- **Tier-1 Deterministic Unit Tests:** 493 tests passing across 47 test suites (`pnpm test`) with zero network model calls:
  - `src/lib/voice/providers/gemini.test.ts`: 23 tests passing covering connect, audio streaming, text fallback, interruption deduplication, abort cancellation, latency p50 computation, secret masking, transcript buffering, kill-switch error degradation, and clean teardown.
  - `src/lib/voice/index.test.ts`: 4 tests passing covering facade factory, default provider selection, and persona prompt wiring parity.
- **Lint Boundary Enforcement:** `pnpm lint` passes cleanly; verified that vendor SDK imports outside `providers/**` trigger `no-restricted-imports` lint errors.
- **TypeScript Typechecking:** `npx tsc --noEmit` passes cleanly with zero errors.
- **Production Next.js Build:** `pnpm build` completes successfully with all dynamic/static routes verified.
