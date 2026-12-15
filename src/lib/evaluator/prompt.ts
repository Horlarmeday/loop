import type { ChatMessage } from '@/lib/model/types';
import type { EvaluatorConceptScope } from './types';

export const RUBRIC_CORRECTNESS = `
- 1-2: Fundamental factual errors or inverted mental models on core mechanics.
- 3: Multiple material technical inaccuracies that would break a production design.
- 4: Core definition is roughly right, but breaks down with factual mistakes on basic edge cases or failure modes.
- 5: Accurate on the happy path, but makes 1-2 noticeable inaccuracies on storage semantics, concurrency, or protocols when probed.
- 6: Generally accurate on standard patterns with minor imprecision on edge cases; no fatal misconceptions.
- 7: Technically sound across the main path and probed edge cases; no material inaccuracies on core principles.
- 8: High technical precision across primary and failure paths; accurately states protocol, engine, or consistency semantics.
- 9-10: Flawless technical precision, proactively catching subtle failure modes and exact engine/runtime/kernel invariants.
`.trim();

export const RUBRIC_DEPTH = `
- 1-2: Surface-level buzzwords only; collapses immediately when asked how anything works underneath.
- 3: Repeats high-level labels without explaining underlying mechanisms or data flow.
- 4: Explains textbook high-level flow, but cannot trace runtime internals, bottlenecks, or failure mechanics when probed.
- 5: Understands basic mechanics on one layer, but stalls when probed on lower-level execution, contention, or recovery paths.
- 6: Explains core internal mechanics accurately on the primary path, with thinner coverage of operational bottlenecks under load.
- 7: Explains concrete internals (data structures, lock/phase/protocol layers) and traces at least one failure mode or bottleneck under load.
- 8: Deep command of internals across multiple failure modes, resource bounds, and operational recovery paths without needing hand-holding.
- 9-10: Mastery of lower-level runtime/engine/hardware constraints and exact scale boundaries.
`.trim();

export const RUBRIC_TRADEOFFS = `
- 1-2: Presents a single solution as a silver bullet; denies or ignores failure modes, bottlenecks, and costs.
- 3: Mentions a generic downside only when pressed, while clinging to a flawed or one-dimensional design.
- 4: Acknowledges a single caveat only after direct interviewer probing, without comparing concrete alternatives.
- 5: Acknowledges tradeoffs when prompted, comparing alternatives qualitatively without operational criteria or numbers.
- 6: Unprompted identification of tradeoffs across concrete alternatives, kept qualitative without quantified bounds.
- 7: Unprompted identification of tradeoffs and quantifies at least one side (latency, throughput, memory, cost, or consistency bound).
- 8: Systematically weighs multiple alternatives across latency, consistency, availability, and operational cost with realistic engineering numbers.
- 9-10: Proactively quantifies tradeoffs with realistic engineering math and names the exact inflection points where designs flip.
`.trim();

export const RUBRIC_COMMUNICATION = `
- 1-2: Disorganized, rambling, defensive, or ignores interviewer redirection.
- 3: Unstructured stream-of-consciousness; buries or misses the actual question asked.
- 4: Understandable in parts, but verbose, tangential, or requires repeated steering to answer the question directly.
- 5: Clear enough to follow, but meanders before landing the core point or leaves ownership/structure fuzzy.
- 6: Direct and coherent answer; occasionally verbose or slightly uneven in structure under follow-up probes.
- 7: Concise, structured, and direct; answers the question asked before expanding and adapts cleanly to probes.
- 8: Crisp top-down structure (explicit assumptions, clear framing, tight signal-to-noise ratio) throughout all probes.
- 9-10: Executive-ready clarity; structured frameworks (e.g., top-down, hypothesis-driven) with effortless signal density.
`.trim();

export const RUBRIC_OVERALL = `
- 1-2: Far below senior engineering bar; major misconceptions or inability to reason under probing.
- 3: Well below senior bar; thin surface answers or significant technical errors.
- 4: Below senior bar; knows happy-path definitions but breaks down under follow-up probing.
- 5: Approaching senior bar; competent fundamentals on the happy path with thin depth or unquantified tradeoffs.
- 6: Borderline senior bar; solid core execution with minor gaps in failure modes, depth, or operational quantification.
- 7: Meets senior bar; accurate reasoning, clear internals, and unprompted tradeoffs across primary and failure paths.
- 8: Strong senior signal; crisp articulation, deep internals, and quantified tradeoffs across multiple failure modes.
- 9-10: Exceeds senior bar; staff-level technical precision, leadership framing, and quantified engineering judgment.
Calibration rule: overall must stay within +/-1 of the rounded mean of the 4 dimension scores, and must not exceed 4 if correctness or depth is 3 or below.
`.trim();

function formatConceptCatalog(concepts: EvaluatorConceptScope[]): string {
  return concepts
    .map(
      (c) =>
        `- id: "${c.id}"\n  title: "${c.title}"\n  summary: "${c.summary}"`,
    )
    .join('\n');
}

/**
 * Builds the cache-stable system prompt prefix for the evaluator.
 *
 * ! ADR-0007: Cache-stable content (instructions, rubrics, concept catalog)
 * ! MUST precede volatile transcript content so prompt caching operates at
 * ! full efficiency.
 */
export function buildEvaluatorSystemPrompt(
  concepts: EvaluatorConceptScope[],
): string {
  const catalog = formatConceptCatalog(concepts);

  return `You are a strict, fair, and calibrated technical interview evaluator for Senior Fullstack and Systems Engineering roles.

Your task is to evaluate the provided interview transcript objectively against a senior hiring bar.
Be brutally honest: unearned praise corrupts candidate preparation. Score what was actually articulated in the transcript.

### Scoring Rubrics (1-10 per dimension):

#### 1. Correctness (1-10)
${RUBRIC_CORRECTNESS}

#### 2. Depth (1-10)
${RUBRIC_DEPTH}

#### 3. Tradeoffs (1-10)
${RUBRIC_TRADEOFFS}

#### 4. Communication (1-10)
${RUBRIC_COMMUNICATION}

#### Overall Score (1-10)
${RUBRIC_OVERALL}

### In-Scope Concepts
Every item in "strengths" and "gaps" MUST use an exact "conceptId" from this list:
${catalog}

### Output Instructions
You MUST respond with valid JSON matching this schema:
{
  "dimensions": {
    "correctness": <integer 1-10>,
    "depth": <integer 1-10>,
    "tradeoffs": <integer 1-10>,
    "communication": <integer 1-10>
  },
  "strengths": [
    {
      "conceptId": "<must be an exact conceptId from the in-scope list>",
      "note": "<concise evidence from transcript of what was articulated well>"
    }
  ],
  "gaps": [
    {
      "conceptId": "<must be an exact conceptId from the in-scope list>",
      "severity": "low" | "medium" | "high",
      "note": "<specific explanation of what the candidate missed or answered incorrectly>"
    }
  ],
  "modelAnswer": "<an articulate, high-signal 90-second answer demonstrating how a senior engineer would address the core interview question(s)>",
  "overall": <integer 1-10>
}

Constraints:
- Maximum of 5 items in "strengths".
- Do not hallucinate or invent concept IDs. Use only in-scope concept IDs.
- Respond with pure JSON only.`;
}

/**
 * Formats transcript messages into readable dialogue lines.
 */
export function formatTranscript(messages: ChatMessage[]): string {
  if (messages.length === 0) {
    return '(Empty transcript)';
  }

  return messages
    .map((m) => {
      const speaker = m.role === 'assistant' ? 'Interviewer' : 'Candidate';
      return `[${speaker}]: ${m.content}`;
    })
    .join('\n\n');
}

/**
 * Assembles the full Evaluator prompt, keeping the system prefix cache-stable.
 */
export function assembleEvaluatorPrompt(opts: {
  conceptsInScope: EvaluatorConceptScope[];
  transcript: ChatMessage[];
}): { system: string; messages: ChatMessage[] } {
  const system = buildEvaluatorSystemPrompt(opts.conceptsInScope);
  const formattedTranscript = formatTranscript(opts.transcript);

  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: `Please evaluate the following interview transcript and emit the structured evaluation report JSON:\n\n${formattedTranscript}`,
    },
  ];

  return { system, messages };
}

/**
 * Assembles a retry turn by appending validation error feedback.
 *
 * Note: previous response is already in the conversation history as the preceding
 * assistant message, so duplicating it in the user turn wastes tokens.
 */
export function assembleRetryMessage(opts: {
  validationError: string;
  previousResponse?: string;
}): ChatMessage {
  return {
    role: 'user',
    content: `Your previous response failed validation with the following error(s):\n${opts.validationError}\n\nPlease fix the errors and output ONLY valid JSON matching the schema and using only in-scope concept IDs.`,
  };
}
