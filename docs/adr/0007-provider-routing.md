# 7. Provider routing: Gemini for the interactive path, Claude for the evaluator

Date: 2026-09-12

## Status

Accepted

## Context

§5.1 of `docs/loop-implementation-plan.md` hardcoded an OpenAI-only routing table
(`gpt-5-mini` for tutor/planner, `gpt-5` for interviewer/evaluator) and marked it
`[DECISION]`. The model IDs were never verified and the choice was never priced —
the plan names models without any cost math, while §10 promises per-session and
per-user cost caps with no numbers attached.

The user rejected OpenAI as the starting point on cost grounds, and asked whether
the CLIs already installed locally (gemini, qwen, claude, cursor-agent, codex,
opencode — all present with OAuth credentials on disk) could serve as the
inference path, as Open Design does.

The workload was modelled: one 30-minute voice interview (~24 turns) plus one
evaluator pass, roughly **101K input tokens and 4.2K output tokens per session**,
priced against published September 2026 rates.

| Model | $/session | $/100 sessions |
|---|---:|---:|
| Gemini 3.8 Flash | 0.092 | 9.17 |
| Qwen3-Max | 0.095 | 9.53 |
| GLM-5.3 | 0.160 | 16.01 |
| Qwen3.8-Max | 0.228 | 22.75 |
| Claude Sonnet 5 | 0.244 | 24.44 |
| Gemini 3.1 Pro | 0.253 | 25.28 |
| Claude Opus 5 | 0.611 | 61.10 |

Three findings overturned the premise of the question:

1. **Cost is not a real constraint at this usage.** The most expensive option is
   61c per interview; a daily interview for a year costs ~$220 on Opus 5 and ~$33
   on Gemini Flash. Choosing on price optimises the wrong variable — a cheap
   evaluator that swings +/-2 on a dimension costs far more than the 50c it saves,
   given [[adr-0003]] makes score stability the foundation of the product.
2. **Input dominates output 30:1** (93K vs 3.1K), because the transcript is
   resent every turn. Prompt caching is therefore the highest-leverage cost lever
   in the system — larger than any provider swap (GLM-5.3 caches at 5x discount,
   Qwen3.8-Max at 8x). The plan never mentions prompt caching.
3. **Voice is cheap** — roughly 2-8c per 30-minute session on realtime audio
   pricing, not the budget-breaker [[adr-0005]] assumed.

## Decision

**Route by what each role actually needs, rather than one provider for
everything.**

- **Interviewer** (interactive, many turns, latency-sensitive, low judgement
  bar) → **Gemini 3.8 Flash**. Cheapest in class, fast, and Gemini Live provides
  realtime speech-to-speech from the same provider — which matters because
  [[adr-0005]] put voice in Phase 1 and speech-to-speech is the binding
  constraint on provider choice, not text.
- **Evaluator** (once per session, background, latency-free, highest judgement
  bar) → **Claude, defaulting to Opus 5**, switchable via the routing table.
  Sonnet 5 is the available downgrade at ~40% of the cost, to be taken **only if
  the golden-transcript harness shows it holds the +/-1 variance gate**. The
  harness from [[adr-0003]] makes this measurable rather than a guess.
- **Offline batch** (question generation per [[adr-0001]], golden-transcript eval
  runs, content seeding) → **the locally installed CLIs**.

**Runtime inference uses HTTP APIs with API keys; the local CLIs are for offline
batch work only.** Driving the CLIs in production was rejected: Loop deploys to
Vercel where no CLI binary or `~/.gemini/oauth_creds.json` exists, so the approach
forecloses deployment; the OAuth credentials are personal subscriptions, which
breaks at customer #2; and subprocess invocation loses streaming, structured
output and abort signals — the three things §5.1's `LanguageModel` interface is
built on — while adding process-spawn latency against [[adr-0005]]'s p50 < 1.2s
budget. Offline batch has none of these constraints and real token savings.

**Prompt caching is a Phase 1 requirement, not an optimisation.** Given the 30:1
input ratio, the cache-stable prefix (system prompt, question context) must be
ordered ahead of the volatile transcript from the first implementation.

## Consequences

**Positive**

- Multi-provider from day one makes §5.1's seam load-bearing immediately, pulling
  the plan's §2.4 "dogfood the seam" validation forward from Phase 2 for free.
- Spend concentrates on the one call that determines product quality, and the
  cheap path covers the high-volume interactive turns.
- One provider (Gemini) covers both text and realtime voice for the interviewer,
  removing a second integration from Phase 1's critical path.
- The evaluator downgrade to Sonnet 5 is a measurable decision, not a guess.

**Negative**

- Two provider integrations and two sets of credentials in Phase 1 rather than
  one.
- Prices were taken from search results rather than providers' own pricing pages
  and will drift; the rates need verifying before commitment, though the
  conclusions (cost is not binding, pick on evaluator quality, cache
  aggressively) are robust to moderate error.
- Cache-friendly prompt ordering constrains how prompts may be assembled, which
  is a real design constraint on the interviewer engine.
- Offline CLI batch and runtime API paths must produce interchangeable output,
  so the `LanguageModel` contract tests (§11) now need to cover a CLI adapter too.
