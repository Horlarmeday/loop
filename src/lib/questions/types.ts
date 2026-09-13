import { z } from 'zod';

export type QuestionKind = 'QUIZ' | 'INTERVIEW';
export type QuestionSource = 'generated' | 'authored';

export const questionKindSchema = z.enum(['QUIZ', 'INTERVIEW']);

export const generatedQuestionSchema = z.object({
  kind: questionKindSchema,
  prompt: z.string().min(10, 'Prompt must be at least 10 characters'),
  modelAnswer: z
    .string()
    .min(10, 'Model answer must be at least 10 characters'),
  difficulty: z.number().int().min(1).max(5).default(3),
});

export type GeneratedQuestion = z.infer<typeof generatedQuestionSchema>;

export const generatedQuestionBatchSchema = z.object({
  questions: z.array(generatedQuestionSchema).min(1),
});

export type GeneratedQuestionBatch = z.infer<
  typeof generatedQuestionBatchSchema
>;

export interface QuestionRecord {
  id: string;
  conceptId: string;
  kind: QuestionKind;
  prompt: string;
  modelAnswer: string;
  difficulty: number;
  source: string;
  approved: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConceptContext {
  id: string;
  title: string;
  summary: string;
  topicId?: string;
}

export interface GenerateQuestionsOptions {
  interviewCount?: number;
  quizCount?: number;
  signal?: AbortSignal;
}
