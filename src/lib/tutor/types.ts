import { z } from 'zod';
import type { ArticulationVerdict } from '@/lib/proficiency/types';
import { TOPIC_IDS } from '@/lib/session/labels';

export const ARTICULATE_PROFICIENCY_THRESHOLD = 50;
export const DEFAULT_LESSON_TURN_CAP = 12;
export const DEFAULT_LESSON_MAX_CONCEPTS = 3;

export type TutorConceptMode = 'EXPLAIN' | 'ARTICULATE';

export type TutorPhase =
  'EXPLAINING' | 'RE_EXPLAINING' | 'ARTICULATING' | 'REFINING' | 'RECAP';

export type LessonCompletionReason =
  'CONCEPTS_COMPLETED' | 'TURN_CAP_REACHED' | 'MANUAL_END';

export type LessonConceptOutcome =
  'KNOWN_WELL' | 'RECOVERED' | 'GAP_NOTED' | 'INCOMPLETE';

export type TutorDirectiveKind =
  | 'OPEN_EXPLAIN'
  | 'OPEN_ARTICULATE'
  | 'AFFIRM_AND_ADVANCE'
  | 'RE_EXPLAIN_AND_REQUIZ'
  | 'CRITIQUE_AND_REFINE'
  | 'FALLBACK_TO_EXPLAIN'
  | 'NOTE_GAP_AND_ADVANCE'
  | 'RECAP';

export const tutorConceptModeSchema = z.enum(['EXPLAIN', 'ARTICULATE']);

export const tutorPhaseSchema = z.enum([
  'EXPLAINING',
  'RE_EXPLAINING',
  'ARTICULATING',
  'REFINING',
  'RECAP',
]);

export const lessonCompletionReasonSchema = z.enum([
  'CONCEPTS_COMPLETED',
  'TURN_CAP_REACHED',
  'MANUAL_END',
]);

export const lessonConceptOutcomeSchema = z.enum([
  'KNOWN_WELL',
  'RECOVERED',
  'GAP_NOTED',
  'INCOMPLETE',
]);

export const lessonConfigInputSchema = z
  .object({
    topicId: z.enum(TOPIC_IDS).optional(),
    conceptId: z.string().trim().min(1).optional(),
    maxConcepts: z.number().int().min(1).max(5).optional(),
    turnCap: z.number().int().min(4).max(20).optional(),
  })
  .strict()
  .refine((data) => Boolean(data.topicId || data.conceptId), {
    message: 'Either topicId or conceptId is required',
  });

export type LessonConfigInput = z.input<typeof lessonConfigInputSchema>;

export const lessonConfigSchema = z.object({
  topicId: z.string().min(1),
  conceptId: z.string().min(1).optional(),
  maxConcepts: z
    .number()
    .int()
    .min(1)
    .max(5)
    .default(DEFAULT_LESSON_MAX_CONCEPTS),
  turnCap: z.number().int().min(4).max(20).default(DEFAULT_LESSON_TURN_CAP),
});

export type LessonConfig = z.infer<typeof lessonConfigSchema>;

export const lessonQuestionSchema = z.object({
  id: z.string().min(1),
  conceptId: z.string().min(1),
  prompt: z.string().min(1),
  modelAnswer: z.string().min(1),
  approved: z.boolean(),
});

export type LessonQuestion = z.infer<typeof lessonQuestionSchema>;

export const articulationGradeSchema = z.object({
  verdict: z.enum(['STRONG', 'SHAKY', 'GAP']),
  missed: z.array(z.string()).max(3),
  seniorWouldName: z.array(z.string()).max(3),
  whatToCut: z.array(z.string()).max(2),
  gapReason: z.string().nullable(),
  summary: z.string().min(1),
});

export type ArticulationGrade = z.infer<typeof articulationGradeSchema>;

export const quizGradeSchema = z.object({
  verdict: z.enum(['CORRECT', 'SHAKY', 'INCORRECT']),
  missingOrWrong: z.string().nullable(),
  deeperNuance: z.string().nullable(),
  summary: z.string().min(1),
});

export type QuizGrade = z.infer<typeof quizGradeSchema>;

export const lessonPathItemSchema = z.object({
  conceptId: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  startingMode: tutorConceptModeSchema,
  initialAssessed: z.boolean(),
  initialScore: z.number().nullable(),
});

export type LessonPathItem = z.infer<typeof lessonPathItemSchema>;

export const lessonConceptResultSchema = z.object({
  conceptId: z.string().min(1),
  conceptTitle: z.string().min(1),
  startingMode: tutorConceptModeSchema,
  outcome: lessonConceptOutcomeSchema,
  fellBackToExplain: z.boolean(),
  attempts: z.number().int().min(0),
  note: z.string().optional(),
  critique: articulationGradeSchema.optional(),
  proficiencyDelta: z.number().optional(),
});

export type LessonConceptResult = z.infer<typeof lessonConceptResultSchema>;

export const lessonRecapItemSchema = z.object({
  conceptId: z.string().min(1),
  conceptTitle: z.string().min(1),
  note: z.string().optional(),
});

export type LessonRecapItem = z.infer<typeof lessonRecapItemSchema>;

export const lessonRecapSchema = z.object({
  knownWell: z.array(lessonRecapItemSchema),
  toReview: z.array(lessonRecapItemSchema),
});

export type LessonRecap = z.infer<typeof lessonRecapSchema>;

export const lessonStateSchema = z.object({
  phase: tutorPhaseSchema,
  mode: tutorConceptModeSchema,
  config: lessonConfigSchema,
  path: z.array(lessonPathItemSchema).min(1),
  conceptIndex: z.number().int().min(0),
  currentQuestion: lessonQuestionSchema,
  attemptsOnConcept: z.number().int().min(0),
  fellBackToExplain: z.boolean(),
  turnCount: z.number().int().min(1),
  askedQuestionIds: z.array(z.string()),
  results: z.array(lessonConceptResultSchema),
  isCompleted: z.boolean(),
  completionReason: lessonCompletionReasonSchema.optional(),
  recap: lessonRecapSchema.optional(),
});

export type LessonState = z.infer<typeof lessonStateSchema>;

export interface ProficiencyAction {
  conceptId: string;
  isApproved: boolean;
  outcome:
    | {
        kind: 'quiz';
        correct: boolean;
        firstTry?: boolean;
        reExplain?: boolean;
      }
    | {
        kind: 'articulation';
        verdict: ArticulationVerdict;
      };
}

export type TutorDirective =
  | {
      kind: 'OPEN_EXPLAIN';
      concept: LessonPathItem;
      question: LessonQuestion;
    }
  | {
      kind: 'OPEN_ARTICULATE';
      concept: LessonPathItem;
    }
  | {
      kind: 'AFFIRM_AND_ADVANCE';
      previousConcept: LessonPathItem;
      deeperNuance: string | null;
      critique?: ArticulationGrade;
      nextConcept: LessonPathItem;
      nextQuestion: LessonQuestion;
    }
  | {
      kind: 'RE_EXPLAIN_AND_REQUIZ';
      concept: LessonPathItem;
      question: LessonQuestion;
      missingOrWrong: string | null;
    }
  | {
      kind: 'CRITIQUE_AND_REFINE';
      concept: LessonPathItem;
      critique: ArticulationGrade;
    }
  | {
      kind: 'FALLBACK_TO_EXPLAIN';
      concept: LessonPathItem;
      question: LessonQuestion;
      critique: ArticulationGrade;
    }
  | {
      kind: 'NOTE_GAP_AND_ADVANCE';
      previousConcept: LessonPathItem;
      gapSummary: string;
      critique?: ArticulationGrade;
      nextConcept: LessonPathItem;
      nextQuestion: LessonQuestion;
    }
  | {
      kind: 'RECAP';
      reason: LessonCompletionReason;
      recap: LessonRecap;
      lastConcept?: LessonPathItem;
      lastSummary?: string;
      lastCritique?: ArticulationGrade;
    };

export type LessonEvent =
  | {
      type: 'QUIZ_GRADED';
      grade: QuizGrade;
      nextQuestion?: LessonQuestion;
    }
  | {
      type: 'ARTICULATION_GRADED';
      grade: ArticulationGrade;
      nextQuestion?: LessonQuestion;
    }
  | {
      type: 'MANUAL_END';
    };

export class TutorStateError extends Error {
  readonly code: 'INVALID_TRANSITION' | 'INVALID_PATH' | 'MISSING_QUESTION';

  constructor(
    message: string,
    options: {
      code: 'INVALID_TRANSITION' | 'INVALID_PATH' | 'MISSING_QUESTION';
    },
  ) {
    super(message);
    this.name = 'TutorStateError';
    this.code = options.code;
  }
}
