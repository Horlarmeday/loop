import type { ChatMessage } from '@/lib/model/types';
import type { EvaluatorConceptScope } from './types';

export const RUBRIC_CORRECTNESS = `
- 1-3: Factual errors, fundamentally flawed mental models, or incorrect architectural mechanics.
- 4-6: Sound basics, but noticeable inaccuracies on edge cases, storage semantics, or protocols.
- 7-8: Technically sound, accurate reasoning, no material inaccuracies on core principles.
- 9-10: Flawless technical precision, identifies subtle failure modes and engine/kernel specifics.
`.trim();

export const RUBRIC_DEPTH = `
- 1-3: Surface-level buzzwords; cannot explain how systems function underneath when probed.
- 4-6: Understands basic mechanics, but falters when questioned on internals, bottlenecks, or failure modes.
- 7-8: Explains deep internals, data structures, protocol layers, and operational behavior under load.
- 9-10: Mastery of lower-level mechanics, hardware/network/engine constraints, and scale boundaries.
`.trim();

export const RUBRIC_TRADEOFFS = `
- 1-3: Presents single solutions as silver bullets; ignores failure modes, bottlenecks, and costs.
- 4-6: Acknowledges tradeoffs only when explicitly prompted; comparisons are qualitative rather than structured.
- 7-8: Unprompted identification of tradeoffs; systematically weighs alternatives across latency, consistency, availability, and cost.
- 9-10: Proactively quantifies tradeoffs with realistic engineering math and identifies inflection points where designs flip.
`.trim();

export const RUBRIC_COMMUNICATION = `
- 1-3: Disorganized, rambling, defensive, or ignores interviewer redirection.
- 4-6: Clear but verbose; occasionally requires steering to stay focused.
- 7-8: Concise, structured, articulate; addresses questions directly before expanding; receptive to interviewer signals.
- 9-10: Executive-ready clarity; structured frameworks (e.g. top-down, hypothesis-driven), crisp delivery.
`.trim();

export const RUBRIC_OVERALL = `
- 1-3: Far below senior engineering bar.
- 4-5: Approaching bar, but significant gaps in depth, correctness, or tradeoffs.
- 6-7: Meets bar for senior level; competent execution with minor areas for refinement.
- 8-10: Exceeds senior bar; strong leadership-level technical depth, articulation, and judgment.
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
