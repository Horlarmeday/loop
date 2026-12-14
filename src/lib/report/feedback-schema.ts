import { z } from 'zod';
import { TOPIC_IDS } from '@/lib/session/labels';

export const FEEDBACK_VERDICT_FILTERS = [
  'all',
  'rated',
  'agree',
  'disagree',
  'unrated',
] as const;

export const FEEDBACK_TOPIC_FILTERS = [...TOPIC_IDS, 'baseline'] as const;

export const MAX_FEEDBACK_NOTE_LENGTH = 2000;

export const reportFeedbackInputSchema = z
  .object({
    verdict: z
      .boolean({ message: 'Verdict must be true, false, or null' })
      .nullable(),
    note: z
      .string({ message: 'Feedback note must be a string' })
      .trim()
      .max(
        MAX_FEEDBACK_NOTE_LENGTH,
        `Feedback note must be ${MAX_FEEDBACK_NOTE_LENGTH} characters or fewer`,
      )
      .transform((val) => (val.length > 0 ? val : null))
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.verdict === null &&
      typeof data.note === 'string' &&
      data.note.length > 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['note'],
        message: 'Cannot save a feedback note without a verdict',
      });
    }
  });

export type ReportFeedbackInput = z.infer<typeof reportFeedbackInputSchema>;

const booleanParamSchema = z
  .enum(['true', 'false'])
  .optional()
  .transform((val) => val === 'true');

export const reportFeedbackQuerySchema = z.object({
  verdict: z.enum(FEEDBACK_VERDICT_FILTERS).optional().default('rated'),
  topic: z.enum(FEEDBACK_TOPIC_FILTERS).optional(),
  hasNote: booleanParamSchema,
  includeTranscript: booleanParamSchema,
  limit: z
    .string()
    .regex(/^\d+$/, 'Limit must be a positive integer')
    .transform((val) => Number.parseInt(val, 10))
    .refine((n) => n >= 1 && n <= 200, 'Limit must be between 1 and 200')
    .optional()
    .default(50),
});

export type ReportFeedbackQueryInput = z.infer<
  typeof reportFeedbackQuerySchema
>;

/**
 * Parses URLSearchParams into a validated feedback query object.
 * Empty or missing values normalize to undefined so defaults apply cleanly.
 */
export function parseFeedbackSearchParams(searchParams: URLSearchParams) {
  const clean = (key: string): string | undefined => {
    const val = searchParams.get(key);
    if (val === null) return undefined;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  };

  return reportFeedbackQuerySchema.safeParse({
    verdict: clean('verdict'),
    topic: clean('topic'),
    hasNote: clean('hasNote'),
    includeTranscript: clean('includeTranscript'),
    limit: clean('limit'),
  });
}
