import { getModel } from '@/lib/model';
import { calculateCostUsd } from '@/lib/model/pricing';
import {
  ModelResponseError,
  ModelUnavailableError,
  type ChatMessage,
  type LanguageModel,
} from '@/lib/model/types';
import {
  articulationGradeSchema,
  quizGradeSchema,
  type ArticulationGrade,
  type LessonPathItem,
  type QuizGrade,
} from './types';

export class TutorGraderError extends Error {
  readonly attempts: number;
  readonly tokensIn: number;
  readonly tokensOut: number;
  readonly costUsd: number;
  readonly lastError: string;
  readonly provider: string;
  readonly model: string;

  constructor(
    message: string,
    details: {
      attempts: number;
      tokensIn: number;
      tokensOut: number;
      costUsd: number;
      lastError: string;
      provider: string;
      model: string;
    },
  ) {
    super(message);
    this.name = 'TutorGraderError';
    this.attempts = details.attempts;
    this.tokensIn = details.tokensIn;
    this.tokensOut = details.tokensOut;
    this.costUsd = details.costUsd;
    this.lastError = details.lastError;
    this.provider = details.provider;
    this.model = details.model;
  }
}

export const articulationGradeJsonSchema = {
  type: 'object',
  properties: {
    verdict: {
      type: 'string',
      enum: ['STRONG', 'SHAKY', 'GAP'],
    },
    missed: {
      type: 'array',
      items: { type: 'string' },
      maxItems: 3,
      description:
        'Specific key points or failure modes omitted from the explanation',
    },
    seniorWouldName: {
      type: 'array',
      items: { type: 'string' },
      maxItems: 3,
      description:
        'Tradeoffs, bounds, or mechanics a senior engineer names unprompted',
    },
    whatToCut: {
      type: 'array',
      items: { type: 'string' },
      maxItems: 2,
      description:
        'Filler, preamble, or tangents to trim to fit a ~90-second interview answer',
    },
    gapReason: {
      type: ['string', 'null'],
      description:
        'Non-null only when verdict is GAP: the concrete technical misconception or missing core mechanic',
    },
    summary: {
      type: 'string',
      description: 'One concise sentence summarizing the articulation quality',
    },
  },
  required: [
    'verdict',
    'missed',
    'seniorWouldName',
    'whatToCut',
    'gapReason',
    'summary',
  ],
};

export const quizGradeJsonSchema = {
  type: 'object',
  properties: {
    verdict: {
      type: 'string',
      enum: ['CORRECT', 'SHAKY', 'INCORRECT'],
    },
    missingOrWrong: {
      type: ['string', 'null'],
      description:
        'What was inaccurate or incomplete when verdict is SHAKY or INCORRECT',
    },
    deeperNuance: {
      type: ['string', 'null'],
      description:
        'One crisp senior-level nuance to leave the user with when verdict is CORRECT',
    },
    summary: {
      type: 'string',
      description: 'One concise sentence summarizing the check-in response',
    },
  },
  required: ['verdict', 'missingOrWrong', 'deeperNuance', 'summary'],
};

export function parseGraderJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fencedMatch = /^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/i.exec(trimmed);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  return JSON.parse(candidate);
}

export function buildArticulationGraderPrompt(opts: {
  concept: Pick<LessonPathItem, 'conceptId' | 'title' | 'summary'>;
  referenceAnswer: string;
  userArticulation: string;
  priorCritique?: ArticulationGrade;
}): { system: string; messages: ChatMessage[] } {
  const system = [
    'You are a strict, calibrated articulation grader for Senior Fullstack Engineering interview coaching.',
    'Grade whether the candidate articulated the concept the way a senior engineer must in ~90 seconds with tradeoffs named unprompted.',
    '',
    '### Articulation Rubric (3 tiers, anchored to the Senior Bar)',
    '- STRONG: Core mechanics are technically sound (no material errors), tradeoffs are named unprompted with at least one concrete consequence/bound, and framing is concise enough for ~90 seconds.',
    '- SHAKY: Fundamental mental model is right, but delivery misses critical tradeoffs a senior would name unprompted, stays too surface-level, or rambles/over-explains.',
    '- GAP: Contains a material technical misconception, inverted mental model, or fails to explain the core mechanism of the concept. Use GAP when the candidate needs the concept re-taught rather than delivery-coached.',
    '',
    '### Concept Under Review',
    `Concept ID: ${opts.concept.conceptId}`,
    `Title: ${opts.concept.title}`,
    `Summary: ${opts.concept.summary}`,
    `Reference Model Answer: ${opts.referenceAnswer}`,
    '',
    'Respond with pure JSON only matching the required schema.',
  ].join('\n');

  const priorSection = opts.priorCritique
    ? `Prior critique given to candidate:\n- Missed: ${opts.priorCritique.missed.join('; ') || 'none'}\n- Senior would name: ${opts.priorCritique.seniorWouldName.join('; ') || 'none'}\n- What to cut: ${opts.priorCritique.whatToCut.join('; ') || 'none'}\n\n`
    : '';

  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: `${priorSection}Candidate articulation:\n${opts.userArticulation}`,
    },
  ];

  return { system, messages };
}

export function buildQuizGraderPrompt(opts: {
  concept: Pick<LessonPathItem, 'conceptId' | 'title' | 'summary'>;
  questionPrompt: string;
  modelAnswer: string;
  userAnswer: string;
}): { system: string; messages: ChatMessage[] } {
  const system = [
    'You are a strict, calibrated check-in quiz grader for Senior Fullstack Engineering coaching.',
    '',
    '### Check-In Quiz Rubric (3 tiers)',
    '- CORRECT: Accurately answers the check-in question and captures the core mechanism or tradeoff.',
    '- SHAKY: Partially right or vague; captures the label or surface idea but misses the key mechanism or condition.',
    '- INCORRECT: Wrong answer, fundamental misconception, or "I don\'t know".',
    '',
    '### Concept & Check-In Question',
    `Concept ID: ${opts.concept.conceptId}`,
    `Title: ${opts.concept.title}`,
    `Summary: ${opts.concept.summary}`,
    `Check-In Question: ${opts.questionPrompt}`,
    `Model Answer: ${opts.modelAnswer}`,
    '',
    'Respond with pure JSON only matching the required schema.',
  ].join('\n');

  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: `Candidate answer:\n${opts.userAnswer}`,
    },
  ];

  return { system, messages };
}

export interface GradeResult<T> {
  grade: T;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  attempts: number;
  provider: string;
  model: string;
}

async function runStructuredGrade<T>(opts: {
  system: string;
  messages: ChatMessage[];
  jsonSchema: object;
  parse: (data: unknown) => T;
  modelOverride?: LanguageModel;
  signal?: AbortSignal;
}): Promise<GradeResult<T>> {
  const model = opts.modelOverride ?? getModel('grader');
  let totalTokensIn = 0;
  let totalTokensOut = 0;
  let attempts = 0;

  attempts++;
  const res1 = await model.generate({
    system: opts.system,
    messages: opts.messages,
    schema: opts.jsonSchema,
    temperature: 0,
    signal: opts.signal,
  });
  totalTokensIn += res1.usage?.tokensIn ?? 0;
  totalTokensOut += res1.usage?.tokensOut ?? 0;

  try {
    const parsed = parseGraderJson(res1.text);
    const grade = opts.parse(parsed);
    const costUsd = calculateCostUsd(model, {
      tokensIn: totalTokensIn,
      tokensOut: totalTokensOut,
    });
    return {
      grade,
      tokensIn: totalTokensIn,
      tokensOut: totalTokensOut,
      costUsd,
      attempts,
      provider: model.provider,
      model: model.model,
    };
  } catch (err1) {
    if (
      err1 instanceof ModelUnavailableError ||
      err1 instanceof ModelResponseError
    ) {
      throw err1;
    }

    const msg1 = err1 instanceof Error ? err1.message : String(err1);
    attempts++;

    const retryMessages: ChatMessage[] = [
      ...opts.messages,
      { role: 'assistant', content: res1.text },
      {
        role: 'user',
        content: `Your previous response failed JSON/schema validation: ${msg1}\nOutput ONLY valid JSON matching the required schema.`,
      },
    ];

    const res2 = await model.generate({
      system: opts.system,
      messages: retryMessages,
      schema: opts.jsonSchema,
      temperature: 0,
      signal: opts.signal,
    });
    totalTokensIn += res2.usage?.tokensIn ?? 0;
    totalTokensOut += res2.usage?.tokensOut ?? 0;

    const costUsd = calculateCostUsd(model, {
      tokensIn: totalTokensIn,
      tokensOut: totalTokensOut,
    });

    try {
      const parsed2 = parseGraderJson(res2.text);
      const grade = opts.parse(parsed2);
      return {
        grade,
        tokensIn: totalTokensIn,
        tokensOut: totalTokensOut,
        costUsd,
        attempts,
        provider: model.provider,
        model: model.model,
      };
    } catch (err2) {
      const msg2 = err2 instanceof Error ? err2.message : String(err2);
      throw new TutorGraderError(`Tutor grader failed after 1 retry: ${msg2}`, {
        attempts,
        tokensIn: totalTokensIn,
        tokensOut: totalTokensOut,
        costUsd,
        lastError: `Attempt 1: ${msg1}; Attempt 2: ${msg2}`,
        provider: model.provider,
        model: model.model,
      });
    }
  }
}

export async function gradeArticulation(opts: {
  concept: Pick<LessonPathItem, 'conceptId' | 'title' | 'summary'>;
  referenceAnswer: string;
  userArticulation: string;
  priorCritique?: ArticulationGrade;
  modelOverride?: LanguageModel;
  signal?: AbortSignal;
}): Promise<GradeResult<ArticulationGrade>> {
  const { system, messages } = buildArticulationGraderPrompt(opts);
  return runStructuredGrade({
    system,
    messages,
    jsonSchema: articulationGradeJsonSchema,
    parse: (data) => articulationGradeSchema.parse(data),
    modelOverride: opts.modelOverride,
    signal: opts.signal,
  });
}

export async function gradeQuizAnswer(opts: {
  concept: Pick<LessonPathItem, 'conceptId' | 'title' | 'summary'>;
  questionPrompt: string;
  modelAnswer: string;
  userAnswer: string;
  modelOverride?: LanguageModel;
  signal?: AbortSignal;
}): Promise<GradeResult<QuizGrade>> {
  const { system, messages } = buildQuizGraderPrompt(opts);
  return runStructuredGrade({
    system,
    messages,
    jsonSchema: quizGradeJsonSchema,
    parse: (data) => quizGradeSchema.parse(data),
    modelOverride: opts.modelOverride,
    signal: opts.signal,
  });
}
