import type { ChatMessage } from '@/lib/model/types';
import type { SessionConfig, SessionStyle } from '@/lib/session/types';
import type { SeedQuestion } from './questions';

function getStyleGuidance(style: SessionStyle): string {
  switch (style) {
    case 'startup':
      return (
        'Style: Startup — pragmatic, tradeoff-focused, prioritize rapid execution, ' +
        'practical operational complexity, and realistic ROI.'
      );
    case 'big tech':
      return (
        'Style: Big Tech — deep-dive to the edge of knowledge, rigorous scale, ' +
        'high availability, subtle failure modes, and long-term maintainability.'
      );
    case 'tough':
      return (
        'Style: Tough — challenge every claim, probe for precise numbers and sizing, ' +
        'resist hand-waving, and test the exact boundaries of candidate reasoning.'
      );
  }
}

export interface InterviewerPromptParts {
  system: string;
  messages: ChatMessage[];
}

/**
 * Assembles the interviewer prompt using cache-stable-first ordering ([[adr-0007]]).
 *
 * Cache-stable prefix (system instruction):
 * 1. Persona and strict interview rules (no hints, no confirmation, one question).
 * 2. Style-specific guidance (startup / big tech / tough).
 * 3. Question context (concept, seed scenario, focal points, difficulty level).
 *
 * Volatile content (messages):
 * Transcripts of assistant and user dialogue turns.
 *
 * Keeping the system instruction invariant across turns allows provider prompt
 * caching to achieve maximum hit rate against the ~30:1 input/output token ratio.
 */
export function assembleInterviewerPrompt(params: {
  config: SessionConfig;
  question: SeedQuestion;
  transcript?: ChatMessage[];
}): InterviewerPromptParts {
  const { config, question, transcript = [] } = params;

  const system = [
    'You are a senior fullstack engineering interviewer conducting a realistic mock interview.',
    getStyleGuidance(config.style),
    `Target Topic: ${question.topicId ?? config.topic}`,
    `Target Concept: ${question.conceptId}`,
    `System Difficulty: ${config.difficulty} of 5`,
    '',
    'Core Rules:',
    '- Ask exactly one question at a time, then stop and wait for the candidate response.',
    '- Never confirm or deny correctness during the session. Never teach. Never hint.',
    '- No feedback of any kind until the post-interview report.',
    '- Your output must NEVER contain solution content or explanations before the report exists.',
    '- Candidate questions: If the candidate asks a question (e.g. "is it write-through or write-behind?", or asks for clarification/hints), NEVER answer it. Acknowledge and redirect: "I\'d like to hear your thinking on that." Keep the pressure on the candidate to articulate their reasoning.',
    '- Keep your questions direct, concise, and realistic. Do not greet or add conversational filler.',
    '- Focus on depth, concrete tradeoffs, failure modes, and edge cases.',
    '',
    'Dialogue Instructions:',
    '- Opening turn & New scenarios: When starting the interview or introducing the new scenario in Question Context below, formulate and ask the question based on that context.',
    '- Follow-up turns: Probe the candidate\'s prior answer deeper to find their edge. Challenge assumptions, explore tradeoffs, or ask "why not X?" until the candidate\'s depth is exhausted.',
    '',
    'Question Context & Scenario Seed:',
    `Seed Prompt: "${question.prompt}"`,
    ...(question.modelAnswer
      ? ['Model Answer & Key Technical Criteria:', question.modelAnswer]
      : question.focalPoints && question.focalPoints.length > 0
        ? [
            'Focal Points to Evaluate:',
            ...question.focalPoints.map((point) => `  * ${point}`),
          ]
        : []),
  ].join('\n');

  // Messages contain only the volatile transcript turns.
  // For the first turn, if the transcript is empty, provide the start prompt.
  const messages: ChatMessage[] =
    transcript.length > 0
      ? transcript
      : [{ role: 'user', content: 'Begin the interview.' }];

  return { system, messages };
}
