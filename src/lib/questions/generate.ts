import { getModel } from '../model';
import { createModelTimeoutSignal, type LanguageModel } from '../model/types';
import {
  type ConceptContext,
  type GeneratedQuestion,
  type GenerateQuestionsOptions,
  generatedQuestionBatchSchema,
} from './types';

export const questionBatchJsonSchema = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: ['QUIZ', 'INTERVIEW'],
          },
          prompt: {
            type: 'string',
            description: 'The interview scenario seed or quiz prompt',
          },
          modelAnswer: {
            type: 'string',
            description:
              'A comprehensive, articulate model answer with key tradeoffs, mechanics, and criteria',
          },
          difficulty: {
            type: 'integer',
            minimum: 1,
            maximum: 5,
          },
        },
        required: ['kind', 'prompt', 'modelAnswer', 'difficulty'],
      },
    },
  },
  required: ['questions'],
};

export function assembleQuestionGenerationPrompt(
  concept: ConceptContext,
  opts?: { interviewCount?: number; quizCount?: number },
): { system: string; userMessage: string } {
  const interviewCount = opts?.interviewCount ?? 2;
  const quizCount = opts?.quizCount ?? 2;

  const countClause =
    interviewCount > 0 && quizCount > 0
      ? `exactly ${interviewCount} INTERVIEW question(s) and ${quizCount} QUIZ question(s)`
      : quizCount > 0
        ? `exactly ${quizCount} QUIZ question(s)`
        : `exactly ${interviewCount} INTERVIEW question(s)`;

  const userSummary =
    interviewCount > 0 && quizCount > 0
      ? `${interviewCount} INTERVIEW questions and ${quizCount} QUIZ questions`
      : quizCount > 0
        ? `${quizCount} QUIZ question${quizCount === 1 ? '' : 's'}`
        : `${interviewCount} INTERVIEW question${interviewCount === 1 ? '' : 's'}`;

  const system = [
    'You are an expert technical curriculum and interview designer creating rigorous, evaluable technical questions for senior engineers.',
    '',
    'Core Instructions:',
    `- Generate ${countClause} based on the provided concept teaching summary.`,
    interviewCount > 0
      ? '- INTERVIEW questions must present a realistic production scenario, system failure, or architecture challenge requiring the candidate to articulate tradeoffs, failure modes, and technical decisions.'
      : '',
    quizCount > 0
      ? '- QUIZ questions must test foundational understanding of the underlying mechanics, properties, or guarantees of the concept.'
      : '',
    '- For every question, provide a detailed, substantive "modelAnswer" explaining the correct reasoning, concrete mechanisms, and critical tradeoffs.',
    '- Set difficulty between 1 and 5 (default 3).',
    '- Output strictly valid JSON conforming to the schema.',
    '',
    'Target Concept Specification:',
    `Concept ID: ${concept.id}`,
    `Concept Title: ${concept.title}`,
    concept.topicId ? `Topic: ${concept.topicId}` : '',
    `Substantive Summary: ${concept.summary}`,
  ]
    .filter(Boolean)
    .join('\n');

  const userMessage = `Generate ${userSummary} for concept "${concept.title}" (${concept.id}).`;

  return { system, userMessage };
}

export async function generateQuestionsForConcept(
  concept: ConceptContext,
  opts?: GenerateQuestionsOptions & { modelOverride?: LanguageModel },
): Promise<GeneratedQuestion[]> {
  const model = opts?.modelOverride ?? getModel('planner');
  const interviewCount = opts?.interviewCount ?? 2;
  const quizCount = opts?.quizCount ?? 2;

  const { system, userMessage } = assembleQuestionGenerationPrompt(concept, {
    interviewCount,
    quizCount,
  });

  const signal = createModelTimeoutSignal(model.provider, opts?.signal);

  const { text } = await model.generate({
    system,
    messages: [{ role: 'user', content: userMessage }],
    schema: questionBatchJsonSchema,
    signal,
    temperature: 0.2,
  });

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch (err) {
    throw new Error(
      `Failed to parse model response as JSON for concept "${concept.id}": ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  const parseResult = generatedQuestionBatchSchema.safeParse(parsedJson);
  if (!parseResult.success) {
    throw new Error(
      `Model response failed question schema validation for concept "${concept.id}": ${parseResult.error.message}`,
    );
  }

  return parseResult.data.questions;
}
