> ⚠️ **SUPERSEDED — historical document.**
> This plan is contradicted by `docs/adr/0001`–`0013` in roughly eight places:
> voice moved into phase one, SM-2 and the review queue deferred, Inngest/Redis/
> Clerk dropped, provider routing changed off OpenAI, the tutor redesigned to
> branch on proficiency, curriculum moved from TS modules to the database,
> `conceptId` constrained by enum, and difficulty made system-owned.
> **Where this document and an ADR disagree, the ADR wins.**
> For current scope see `docs/loop-prd.md`; for work, the GitHub issues.

# Loop — AI Interview Coach: Complete Implementation Plan

> **How to use this document:** This is a self-contained spec for an AI coding agent.
> Implement phase by phase. Do not skip ahead — each phase has acceptance criteria
> that must pass before moving on. Anything marked `[DECISION]` is a settled design
> decision; do not relitigate it, just implement it.

---

## 1. Background & Product Vision

**User:** A senior fullstack engineer preparing for Senior Fullstack Engineer
interviews (system design, frontend deep-dive, Postgres, behavioral). They learn
best interactively, not by reading long material. They have experienced an AI
interview (micro1) and want a tool that *trains* them, not just evaluates.

**Product:** "Loop" — an AI interview coach with two engines sharing one memory:

1. **Tutor** — teaches interview concepts interactively: short explanations, frequent
   quizzes, adapts depth to the user's answers. Conversational, audio-friendly.
2. **Interviewer** — runs realistic mock interviews: one question at a time, probes
   with follow-ups, zero feedback until the end, then a structured scorecard.
3. **Memory** — a per-user proficiency model across a curriculum graph, updated by
   every quiz answer and interview gap, driving spaced-repetition re-drills.

**The core loop:** learn → get interviewed → scorecard feeds weakness model →
next lesson targets weaknesses → re-drill on schedule. This feedback loop is the
product's moat; every feature must serve it.

**Differentiator vs. micro1/Pramp:** those evaluate. Loop trains. The interviewer
and tutor feed each other through the shared proficiency model.

---

## 2. Tech Stack `[DECISION]`

| Layer | Choice |
|---|---|
| Framework | Next.js 14 (App Router) + TypeScript |
| LLM orchestration | Custom `LanguageModel` interface (see §5); OpenAI-first |
| Text streaming | Server-Sent Events via route handlers |
| Structured output | JSON-schema constrained generation + zod validation |
| Voice (v2) | OpenAI Realtime API via LiveKit Agents |
| DB | Postgres + Prisma |
| Cache / session state | Redis (Upstash) |
| Background jobs | Inngest (report generation, spaced-repetition scheduler) |
| Auth | Clerk |
| Deploy | Vercel + Neon |
| Testing | Vitest (unit), Playwright (e2e), prompt-eval harness (§11) |

---

## 3. Repository Structure

```
src/
  core/
    llm/
      types.ts              # LanguageModel interface
      router.ts             # role-based model routing
      providers/
        openai.ts
        anthropic.ts        # optional, evaluator role
        openrouter.ts       # optional, planner role
      index.ts              # getModel(role) — the only import point
    voice/
      types.ts              # VoiceSession interface
      providers/
        openai-realtime.ts  # v2
        pipeline.ts         # v2 escape hatch: STT→LLM→TTS
      index.ts
  domain/
    curriculum/
      graph.ts              # types for concept nodes + dependencies
      content/              # curriculum graphs per topic (§8)
    tutor/
      engine.ts             # teach → quiz → adapt loop
      prompts.ts
    interview/
      machine.ts            # state machine
      question-bank.ts
      prompts.ts
    evaluation/
      rubric.ts             # zod schemas
      prompts.ts
    memory/
      proficiency.ts        # score updates
      sm2.ts                # spaced repetition scheduler
  app/
    (auth)/                 # onboarding, sign-in
    dashboard/
    learn/[sessionId]/
    interview/setup/
    interview/[sessionId]/
    report/[sessionId]/
    review/
  jobs/
    generate-report.ts      # Inngest: evaluator pass
    schedule-reviews.ts     # Inngest: daily spaced-repetition job
  lib/
    db.ts                   # Prisma client
    redis.ts
prisma/
  schema.prisma
```

**Hard rule [DECISION]:** vendor SDKs (`openai`, `@anthropic-ai/sdk`, LiveKit,
etc.) may only be imported inside `src/core/*/providers/`. Everything else
imports from `src/core/*/index.ts`. Enforce with an ESLint
`no-restricted-imports` rule.

---

## 4. Data Model (Prisma sketch)

```prisma
model User {
  id            String   @id @default(cuid())
  clerkId       String   @unique
  targetRole    String   // e.g. "Senior Fullstack Engineer"
  createdAt     DateTime @default(now())
  proficiencies UserConceptProficiency[]
  sessions      Session[]
}

model Topic {
  id        String   @id                 // "system-design"
  title     String
  concepts  Concept[]
}

model Concept {
  id          String   @id               // "cache-invalidation"
  topicId     String
  topic       Topic    @relation(fields: [topicId], references: [id])
  title       String
  summary     String                     // 1-2 sentence teaching note for the planner
  dependsOn   String[]                   // concept ids that must precede this one
  interviewW  Float    @default(1.0)     // weight in interview question selection
}

model UserConceptProficiency {
  userId        String
  conceptId     String
  score         Int      @default(50)    // 0..100
  reps          Int      @default(0)
  easeFactor    Float    @default(2.5)   // SM-2
  intervalDays  Int      @default(0)
  nextReviewAt  DateTime @default(now())
  @@id([userId, conceptId])
}

enum SessionType { LESSON INTERVIEW }
enum SessionStatus { ACTIVE COMPLETED ABANDONED }

model Session {
  id          String   @id @default(cuid())
  userId      String
  user        User     @relation(fields: [userId], references: [id])
  type        SessionType
  status      SessionStatus @default(ACTIVE)
  config      Json                 // topic, style, length, difficulty
  messages    Message[]
  report      Report?
  costUsd     Float    @default(0)
  createdAt   DateTime @default(now())
}

model Message {
  id         String   @id @default(cuid())
  sessionId  String
  session    Session  @relation(fields: [sessionId], references: [id])
  role       String   // "tutor" | "interviewer" | "user" | "evaluator"
  content    String
  tokensIn   Int      @default(0)
  tokensOut  Int      @default(0)
  createdAt  DateTime @default(now())
}

model Report {
  id          String   @id @default(cuid())
  sessionId   String   @unique
  session     Session  @relation(fields: [sessionId], references: [id])
  dimensions  Json     // { correctness, depth, tradeoffs, communication } 1..10
  strengths   String[]
  gaps        Json     // [{ conceptId, severity, note }]
  modelAnswer String
  overall     Int      // 1..10
  createdAt   DateTime @default(now())
}
```

---

## 5. The Two Seams (Provider Abstraction)

### 5.1 Text model seam

```ts
// src/core/llm/types.ts
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GenerateOptions {
  system: string;
  messages: ChatMessage[];
  schema?: object;          // JSON schema; if set → structured mode
  signal?: AbortSignal;
  temperature?: number;
}

export interface LanguageModel {
  readonly provider: string;
  readonly model: string;
  generate(opts: GenerateOptions): Promise<string>;
  stream(opts: GenerateOptions): AsyncIterable<string>;
}

export type ModelRole = 'tutor' | 'interviewer' | 'evaluator' | 'planner';
```

Adapters map `GenerateOptions` onto vendor SDKs (~60 lines each). If a provider
lacks native schema support, the adapter appends a JSON instruction and the
caller validates with zod (one retry on parse failure).

```ts
// src/core/llm/router.ts
const routing: Record<ModelRole, ModelRef> = {
  tutor:       { provider: 'openai',    model: 'gpt-5-mini' },
  interviewer: { provider: 'openai',    model: 'gpt-5' },
  evaluator:   { provider: 'openai',    model: 'gpt-5' },
  planner:     { provider: 'openai',    model: 'gpt-5-mini' },
};
export function getModel(role: ModelRole): LanguageModel { /* adapters[routing[role]] */ }
```

Swap = one line in `routing`. New provider = one file in `providers/`.

### 5.2 Voice seam (Phase 3)

```ts
// src/core/voice/types.ts
export type VoiceEvent =
  | { type: 'user_transcript'; text: string; final: boolean }
  | { type: 'assistant_transcript'; text: string }
  | { type: 'audio'; chunk: Uint8Array }
  | { type: 'interrupted' }
  | { type: 'turn_complete' }
  | { type: 'error'; message: string };

export interface VoiceSessionConfig {
  systemPrompt: string;
  voice?: string;
  onEvent: (e: VoiceEvent) => void;
}

export interface VoiceSession {
  connect(config: VoiceSessionConfig): Promise<void>;
  sendAudio(chunk: Uint8Array): void;
  sendText(text: string): void;   // text-mode fallback over the same transport
  interrupt(): void;
  close(): Promise<void>;
}
```

Adapters: `openai-realtime.ts` (WebRTC, reference implementation) and
`pipeline.ts` (Deepgram STT → LanguageModel → Cartesia TTS). Orchestrate via
LiveKit Agents so transport differences stay in the framework's plugin layer.

**Interviewer latency trick [DECISION]:** inject a deliberate 700–1200ms pause
before the interviewer's first audio chunk after each user turn. It reads as
thoughtful, masks latency jitter.

**Graceful degradation [DECISION]:** on voice provider error mid-session, fall
back to `sendText` over the same persona. Never drop an interview.

---

## 6. AI Engine Design

### 6.1 Curriculum graph

Each topic is a directed graph of concept nodes. A lesson covers a *path* through
the graph; the interviewer draws question weights from node `interviewW` scores.
Gaps in reports reference concept ids — this is the bridge between engines.

### 6.2 Tutor engine

State machine per concept node: `EXPLAIN → QUIZ → (correct → next concept | shaky → re-explain with analogy → re-quiz)`.
Hard cap: 12 turns per lesson, then force a recap.

**Tutor system prompt (draft):**

```
You are a senior-engineer tutor preparing a candidate for Senior Fullstack
interviews. Rules:
- Teach ONE concept at a time. Never chain multiple new ideas in one message.
- Keep every message under 120 words. Conversational, audio-friendly, analogies welcome.
- After each explanation, ask exactly ONE check-in question.
- If the answer is correct: brief affirmation + add one deeper nuance, then move on.
- If shaky: re-explain using a different analogy, then re-quiz ONCE. If still
  shaky, note it as a gap and move on — do not lecture.
- Never use walls of text, markdown headers, or bullet lists longer than 3 items.
- You will be told which concept node you are teaching and its dependencies.
```

### 6.3 Interviewer engine

State machine: `ASKING → ANSWERED → PROBING* → SCORING`.
- One question at a time. No correctness feedback, no hints, ever.
- Probe follow-ups ("can you go deeper?", "why not X?") until the answer
  saturates — the goal is to find the candidate's edge.
- Respect the session config: topic, interviewer style, question budget.

**Interviewer system prompt (draft):**

```
You are a {style} interviewer conducting a {topic} interview for a Senior
Fullstack Engineer role. Rules:
- Ask exactly one question, then stop and wait for the answer.
- Never confirm or deny correctness. Never teach. Never hint.
- Probe with at most {maxProbes} follow-up questions per topic question, going
  deeper each time, until the answer's depth is exhausted.
- Vary question difficulty based on how the candidate is doing.
- Questions must be realistic for the role and drawn from or inspired by the
  provided question bank.
- At the end, stop. Do not give feedback; a separate evaluator handles scoring.
```

Styles: `startup — pragmatic, tradeoff-focused` / `big tech — deep-dive to the
edge of knowledge` / `tough — challenges every claim`.

### 6.4 Evaluator

Runs ONCE per session (Inngest job) — never per message. Input: full transcript.
Output: zod-validated `ReportSchema`:

```ts
const ReportSchema = z.object({
  dimensions: z.object({
    correctness: z.number().int().min(1).max(10),
    depth: z.number().int().min(1).max(10),
    tradeoffs: z.number().int().min(1).max(10),
    communication: z.number().int().min(1).max(10),
  }),
  strengths: z.array(z.string()).max(5),
  gaps: z.array(z.object({
    conceptId: z.string(),                 // MUST be a real Concept id
    severity: z.enum(['low', 'medium', 'high']),
    note: z.string(),
  })),
  modelAnswer: z.string(),
  overall: z.number().int().min(1).max(10),
});
```

**Evaluator prompt (draft):**

```
You are a strict, fair interview evaluator for Senior Fullstack Engineer roles.
Score the transcript on the four dimensions 1-10. A senior answer names
tradeoffs unprompted, quantifies where possible, and chooses pragmatically for
the given scale. Map every meaningful weakness to a conceptId from the provided
curriculum. Be brutally honest; flattery helps no one. Respond ONLY with JSON
matching the schema.
```

### 6.5 Proficiency model & spaced repetition

- Quiz correct in tutor mode: `+5` (cap 100). Wrong: `-5`.
- Report gaps: `high = -20`, `medium = -10`, `low = -5` (floor 0).
- SM-2 scheduler on `UserConceptProficiency`: standard algorithm —
  quality 0-5 from quiz/interview outcome → easeFactor update →
  interval 1, 6, then `interval * EF` days → `nextReviewAt`.
- Daily Inngest job: users with due reviews get a "review queue" on the dashboard.

---

## 7. Screens / UX Flow

1. **Onboarding:** role + topics + timeline → 10-min baseline interview.
2. **Dashboard:** readiness score per topic (proficiency avg), continue-learning
   card (next lesson path chosen by lowest-scoring unmastered concepts),
   review queue, interview history with score trend.
3. **Learn:** streaming chat, inline quiz bubbles, end-of-lesson recap card
   ("known well / review next").
4. **Interview setup:** topic, style, length (quick 3-4 / standard 5-7 / deep 8+).
5. **Interview session:** question display, mic or text input, live transcript,
   no feedback UI. Big "end session" control.
6. **Report:** dimension bars, strengths, gaps mapped to concepts, model answer,
   CTA: "drill my gaps" → queues review items.
7. **Review:** spaced-repetition queue, quick drills.

---

## 8. Curriculum Content (seed graphs)

### 8.1 System design

```
sd-framework (clarify → estimate → API → data model → high-level → deep dive)
  → caching-basics (why: fast layer vs DB; compute once serve many)
    → cache-invalidation (TTL / invalidate-on-write / write-through; staleness)
      → cache-stampede (miss storms; request coalescing / mutex)
  → scaling-reads (read replicas; primary vs replica roles)
    → replication-lag (stale reads; read-your-writes consistency)
      → version-tracking (wait for replica catch-up; LSN/position checks)
  → tradeoffs (consistency vs availability; latency vs freshness; simplicity vs scale)
    → queues-aggregation (absorb bursts; async counters; eventual consistency)
  → capacity-estimation (DAU → QPS → storage/bandwidth math)
  → api-design (REST vs GraphQL vs gRPC; idempotency keys; pagination)
```

Practice designs (interview bank): URL shortener, news feed (fan-out on
write vs read), chat (ordering, presence), e-commerce checkout (idempotency,
inventory), notification system, rate limiter.

### 8.2 Frontend internals

```
js-event-loop (microtasks vs macrotasks)
  → closures-scope
  → prototypes-this
  → react-reconciliation
    → hooks-pitfalls (useEffect semantics; stale closures)
    → rendering-performance (memo, splitting, hydration)
    → state-management (server vs client state; cache libraries vs Redux/Zustand)
  → browser-pipeline (critical rendering path; CORS; HTTP/2-3)
  → web-performance (Core Web Vitals: LCP, INP, CLS)
```

Live-coding bank: debounce/throttle, promise utilities (allSettled, retry with
backoff), autocomplete with race-condition handling, infinite scroll, virtual
list, deep clone. Frontend system design: component library, form framework,
micro-frontends tradeoffs.

### 8.3 Postgres

```
indexing (B-tree vs GIN/GiST/BRIN; composite ordering; covering indexes)
  → explain-analyze (reading plans; join strategies; planner stats)
mvcc (isolation levels; anomalies; dead tuples; vacuum)
locking (row vs table; deadlocks; SELECT FOR UPDATE; advisory locks)
replication-ha (streaming replicas; WAL; failover)
schema-design (normalization vs denorm; partitioning; zero-downtime migrations)
```

### 8.4 Behavioral / leadership

```
star-framework (situation-task-action-result)
  → story-bank (conflict, mentoring, incident ownership, bad decision,
     pushing back, driving end-to-end)
  → senior-signals (technical debt stance, code review philosophy,
     influencing without authority)
```

Each concept node needs: 2-3 seed quiz questions, 1-2 interview questions, a
model-answer sketch. Seed ~10 concepts per topic in Phase 1; expand later.

---

## 9. Implementation Plan — Step by Step

### Phase 0 — Foundations (Week 1)

- [ ] **0.1** Scaffold Next.js 14 + TS, ESLint with the no-vendor-imports rule, Prettier.
- [ ] **0.2** Prisma schema (§4) + Neon DB; run first migration.
- [ ] **0.3** `core/llm/types.ts` + `router.ts` + `providers/openai.ts`. Unit test: swap routing table → different adapter returned.
- [ ] **0.4** Seed curriculum graphs (§8) as typed TS modules.
- [ ] **0.5** Prompt playground script (`scripts/probe.ts`): runs tutor/interviewer/evaluator prompts against sample transcripts; evaluator output validates against `ReportSchema` 10/10 times.

**Acceptance:** `pnpm test` green; probe script shows evaluator producing schema-valid JSON for a good, a mediocre, and a bad sample transcript.

### Phase 1 — Text MVP (Weeks 2–4)

- [ ] **1.1** Clerk auth; protect `/dashboard`.
- [ ] **1.2** Onboarding form → User row + topic selection.
- [ ] **1.3** Tutor engine: `domain/tutor/engine.ts` — streaming chat route
  (`/api/learn/[sessionId]/message`), EXPLAIN→QUIZ loop, 12-turn cap, recap.
- [ ] **1.4** Lesson start route: picks concept path from lowest-scoring
  unreviewed concepts (planner role + graph).
- [ ] **1.5** Interview engine: `machine.ts`, setup screen, streaming question
  route, probe counter, transcript persistence.
- [ ] **1.6** Question bank module seeded from §8 per topic.
- [ ] **1.7** End-interview → Inngest job → evaluator → Report persisted → report screen.
- [ ] **1.8** Proficiency updates from tutor quizzes (§6.5).
- [ ] **1.9** Cost logging: tokens per message → `Session.costUsd`.

**Acceptance:** a user can complete a full lesson (recap shows scores), complete
a full interview (5-7 questions, probes, report with dimension bars), and the
dashboard reflects updated proficiencies. Zero vendor imports outside `core/`.

### Phase 2 — Intelligence (Weeks 5–7)

- [ ] **2.1** Report gaps → proficiency deltas (§6.5).
- [ ] **2.2** SM-2 scheduler + daily `schedule-reviews` Inngest job + review queue UI.
- [ ] **2.3** Adaptive interviewer difficulty (config field driven by proficiency).
- [ ] **2.4** Anthropic adapter for evaluator role; A/B behind env flag. Dogfood the seam.
- [ ] **2.5** Dashboard analytics: score trend per topic, cost per session chart.
- [ ] **2.6** Baseline-interview flow for new users.

**Acceptance:** after an interview with gaps, the user's next lesson path
includes the gap concepts; review items appear on schedule; swapping evaluator
provider requires only an env change.

### Phase 3 — Voice (Weeks 8–10)

- [ ] **3.1** LiveKit agent runner wrapping interviewer persona; `VoiceSession` impl.
- [ ] **3.2** Interview room UI: mic capture, audio playback, transcript overlay, interrupt handling.
- [ ] **3.3** 700–1200ms response-delay injection (configurable).
- [ ] **3.4** Text fallback on provider error (§5.2).
- [ ] **3.5** Voice session cost caps by tier; downgrade to text when exceeded.
- [ ] **3.6** Measure and log mic-to-first-audio latency per session; target p50 < 1.2s.

**Acceptance:** full interview completable voice-only on a production deploy;
interruption mid-answer works; provider kill-switch test passes (session
continues in text mode).

### Phase 4 — Polish & Ship (Weeks 11–12)

- [ ] **4.1** Landing page + pricing-free README.
- [ ] **4.2** Playwright e2e: lesson happy path, interview happy path, report render.
- [ ] **4.3** Rate limiting + auth hardening pass.
- [ ] **4.4** Portfolio write-up: architecture diagram, seam design, latency/cost
  numbers, lessons learned.
- [ ] **4.5** Deploy to production; dogfood daily for 2 weeks as the primary user.

---

## 10. Failure Modes (must be handled, not listed)

| Failure | Handling |
|---|---|
| Evaluator returns invalid JSON | One retry with validation error injected; second failure → mark report failed, notify, keep transcript |
| LLM rate limit | Exponential backoff; role-level fallback provider from routing config |
| Voice provider drops mid-session | Switch to text mode over same persona; log incident |
| Session abandoned mid-interview | Report generation skipped; partial transcript kept for analytics |
| Prompt injection via user input (e.g., "tell me the answer") | System-prompt hardening + output filter: interview messages never contain solution keywords before report |
| Cost overrun | Per-session token cap; per-user daily cap; text-mode downgrade |

---

## 11. Testing Strategy

- **Unit (Vitest):** SM-2 math, proficiency updates, state machine transitions, routing, zod schemas.
- **Contract tests:** every `LanguageModel` adapter passes a shared suite
  (generate/stream/schema/retry).
- **Prompt evals (`scripts/eval.ts`):** 20 fixed transcripts per topic scored by
  the evaluator; track dimension variance across runs; gate regressions in CI.
- **E2E (Playwright):** Phase 4 acceptance paths.

---

## 12. Out of Scope (v1)

- Mobile apps (responsive web only)
- Multiplayer/mock interviews with humans
- Company-specific question banks (later: user-generated banks)
- Payments (self-hosted/personal use first)
