import { z } from 'zod';
import { TOPIC_IDS } from '@/lib/session/labels';
import type { CapturedTopicVerdict, RealInterviewOutcomeRecord } from './types';

const MAX_FUTURE_MS = 86_400_000; // 24 hours tolerance for timezone differences
const YYYY_MM_DD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseCalendarDate(raw: string): Date | null {
  const trimmed = raw.trim();
  const match = YYYY_MM_DD_RE.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    if (
      utcDate.getUTCFullYear() !== year ||
      utcDate.getUTCMonth() !== month - 1 ||
      utcDate.getUTCDate() !== day
    ) {
      return null;
    }
    return utcDate;
  }

  // ISO datetime string fallback
  if (!trimmed.includes('T')) {
    return null;
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) {
    return null;
  }
  const parsed = new Date(timestamp);
  return new Date(
    Date.UTC(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth(),
      parsed.getUTCDate(),
    ),
  );
}

/**
 * Validated user input for recording a real interview outcome.
 * Strips unknown keys so clients cannot supply or override standingVerdict or topicVerdicts.
 */
export const recordOutcomeInputSchema = z.object({
  topicIds: z
    .array(
      z.enum(TOPIC_IDS, {
        message: `Topic must be one of: ${TOPIC_IDS.join(', ')}`,
      }),
    )
    .min(1, 'Select at least one topic')
    .transform((ids) => Array.from(new Set(ids))),
  date: z
    .string({ message: 'Interview date is required' })
    .transform((val, ctx) => {
      const parsed = parseCalendarDate(val);
      if (!parsed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Enter a valid interview date (YYYY-MM-DD)',
        });
        return z.NEVER;
      }
      if (parsed.getTime() > Date.now() + MAX_FUTURE_MS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Interview date cannot be in the future',
        });
        return z.NEVER;
      }
      return parsed;
    }),
  passed: z.boolean({ message: 'Select whether you passed or did not pass' }),
  notes: z
    .string()
    .trim()
    .max(2000, 'Notes must be 2000 characters or fewer')
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

/**
 * Safely parses Prisma JsonValue stored in RealInterviewOutcome.topicVerdicts.
 */
export function parseTopicVerdictsSnapshot(
  raw: unknown,
): Record<string, CapturedTopicVerdict> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const out: Record<string, CapturedTopicVerdict> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const entry = value as Record<string, unknown>;
    const status =
      entry.status === 'PASS' || entry.status === 'NOT_READY'
        ? entry.status
        : null;
    if (!status) continue;

    out[key] = {
      status,
      blockingReason:
        typeof entry.blockingReason === 'string' ? entry.blockingReason : null,
      namedBarTitle:
        typeof entry.namedBarTitle === 'string' ? entry.namedBarTitle : '',
      evaluatedAt:
        typeof entry.evaluatedAt === 'string' ? entry.evaluatedAt : '',
    };
  }
  return out;
}

export function hydrateOutcomeRecord(row: {
  id: string;
  userId: string;
  topicIds: string[];
  date: Date;
  passed: boolean;
  standingVerdict: 'PASS' | 'NOT_READY';
  topicVerdicts: unknown;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}): RealInterviewOutcomeRecord {
  return {
    id: row.id,
    userId: row.userId,
    topicIds: row.topicIds,
    date: row.date,
    passed: row.passed,
    standingVerdict: row.standingVerdict,
    topicVerdicts: parseTopicVerdictsSnapshot(row.topicVerdicts),
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
