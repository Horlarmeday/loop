import { z } from 'zod';
import { SEED_TOPIC_IDS } from '@/lib/interview/questions';
import { derivePracticeDifficulty } from '@/lib/proficiency/difficulty';
import type { SessionConfig, SessionLength } from './types';

export const DEFAULT_DIFFICULTY = 3;

export const SESSION_STYLES = ['startup', 'big tech', 'tough'] as const;
export const SESSION_LENGTHS = ['quick', 'standard', 'deep'] as const;

export class SessionConfigError extends Error {
  readonly code: 'INVALID_CONFIG' | 'STALE_CONFIG' | 'MISSING_CONFIG';
  readonly details?: z.ZodIssue[];

  constructor(
    message: string,
    options: {
      code: 'INVALID_CONFIG' | 'STALE_CONFIG' | 'MISSING_CONFIG';
      details?: z.ZodIssue[];
    },
  ) {
    super(message);
    this.name = 'SessionConfigError';
    this.code = options.code;
    this.details = options.details;
  }
}

export const ALL_CONFIG_TOPIC_IDS = [...SEED_TOPIC_IDS, 'baseline'] as const;

/**
 * User-facing input schema.
 * Users select topic, style, and length for standard sessions,
 * or baseline with activeTopics for baseline measurement.
 * Difficulty is system-owned ([[adr-0009]]) and strictly disallowed in user input.
 */
export const sessionConfigInputSchema = z
  .object({
    topic: z
      .enum(ALL_CONFIG_TOPIC_IDS, {
        message: `Topic must be one of: ${SEED_TOPIC_IDS.join(', ')}`,
      })
      .optional(),
    activeTopics: z.array(z.enum(SEED_TOPIC_IDS)).optional(),
    style: z.enum(SESSION_STYLES).optional(),
    length: z.enum(SESSION_LENGTHS).optional(),
    practice: z.boolean().default(false),
    baseline: z.boolean().default(false),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.baseline) {
      if (data.practice) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Baseline interview cannot be a practice session',
          path: ['practice'],
        });
      }
      if (!data.activeTopics || data.activeTopics.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Baseline interview requires at least one active topic',
          path: ['activeTopics'],
        });
      }
    } else {
      if (!data.topic || data.topic === 'baseline') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Topic must be one of: ${SEED_TOPIC_IDS.join(', ')}`,
          path: ['topic'],
        });
      }
      if (!data.style) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Style must be 'startup', 'big tech', or 'tough'",
          path: ['style'],
        });
      }
      if (!data.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Length must be 'quick', 'standard', or 'deep'",
          path: ['length'],
        });
      }
    }
  });

// ! Derived, not hand-written: a parallel interface drifted the moment `practice`
// ! was added to the schema, leaving the declared input type contradicting what
// ! createSessionConfig actually accepts.
export type SessionConfigInput = z.input<typeof sessionConfigInputSchema>;

// ! Practice runs below the system difficulty ([[adr-0009]]). Difficulty stays
// ! system-owned either way — the user opts into practice, never into a number.
export const PRACTICE_DIFFICULTY = 2;

export const DEFAULT_LIMITS_BY_LENGTH: Record<
  SessionLength,
  { probeBudget: number; turnCap: number }
> = {
  quick: { probeBudget: 1, turnCap: 8 },
  standard: { probeBudget: 2, turnCap: 16 },
  deep: { probeBudget: 3, turnCap: 26 },
};

/**
 * Full session config schema stored in Postgres.
 * Parsed on every read to ensure boundary correctness.
 */
export const sessionConfigSchema = z
  .object({
    topic: z.enum(ALL_CONFIG_TOPIC_IDS),
    activeTopics: z.array(z.enum(SEED_TOPIC_IDS)).optional(),
    style: z.enum(SESSION_STYLES),
    length: z.enum(SESSION_LENGTHS),
    difficulty: z.number().int().min(1).max(5).default(DEFAULT_DIFFICULTY),
    systemDifficulty: z.number().int().min(1).max(5).optional(),
    // ! No default: `practice` also lives as a Session column and drives the
    // ! Readiness Verdict exclusion ([[adr-0009]]). Defaulting a missing value to
    // ! false would let a practice row silently read as a scored one.
    practice: z.boolean(),
    baseline: z.boolean().default(false),
    probeBudget: z.number().int().min(0).optional(),
    turnCap: z.number().int().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.baseline) {
      if (!data.activeTopics || data.activeTopics.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Baseline session requires at least one active topic',
          path: ['activeTopics'],
        });
      }
    }
  })
  .transform((data) => {
    if (data.baseline) {
      return {
        ...data,
        topic: 'baseline',
        style: 'big tech' as const,
        length: 'quick' as const,
        difficulty: DEFAULT_DIFFICULTY,
        systemDifficulty: DEFAULT_DIFFICULTY,
        practice: false,
        baseline: true,
        probeBudget: data.probeBudget ?? 1,
        turnCap: data.turnCap ?? 16,
      };
    }
    const limits = DEFAULT_LIMITS_BY_LENGTH[data.length];
    return {
      ...data,
      systemDifficulty: data.systemDifficulty ?? data.difficulty,
      baseline: false,
      probeBudget: data.probeBudget ?? limits.probeBudget,
      turnCap: data.turnCap ?? limits.turnCap,
    };
  });

/**
 * Builds a validated SessionConfig from user input, attaching system-owned
 * default or derived difficulty, practice flag, probeBudget, and turnCap.
 */
export function createSessionConfig(
  input: unknown,
  options?: { systemDifficulty?: number },
): SessionConfig {
  const parsedInput = sessionConfigInputSchema.parse(input);
  if (parsedInput.baseline) {
    return sessionConfigSchema.parse({
      ...parsedInput,
      topic: 'baseline',
      style: 'big tech',
      length: 'quick',
      difficulty: DEFAULT_DIFFICULTY,
      systemDifficulty: DEFAULT_DIFFICULTY,
      practice: false,
      baseline: true,
      activeTopics: parsedInput.activeTopics,
      probeBudget: 1,
      turnCap: 16,
    });
  }

  const sysDiff = options?.systemDifficulty ?? DEFAULT_DIFFICULTY;
  const activeDifficulty = parsedInput.practice
    ? derivePracticeDifficulty(sysDiff)
    : sysDiff;

  const limits = DEFAULT_LIMITS_BY_LENGTH[parsedInput.length!];
  return sessionConfigSchema.parse({
    ...parsedInput,
    difficulty: activeDifficulty,
    systemDifficulty: sysDiff,
    probeBudget: limits.probeBudget,
    turnCap: limits.turnCap,
    baseline: false,
  });
}

/**
 * Parses raw JSON configuration loaded from Session.config.
 * Throws SessionConfigError on missing, stale, or invalid shapes.
 */
export function parseSessionConfig(raw: unknown): SessionConfig {
  if (raw === null || raw === undefined) {
    throw new SessionConfigError('Session config is missing', {
      code: 'MISSING_CONFIG',
    });
  }

  const result = sessionConfigSchema.safeParse(raw);
  if (!result.success) {
    throw new SessionConfigError(
      `Session config shape is invalid or stale: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ')}`,
      {
        code: 'STALE_CONFIG',
        details: result.error.issues,
      },
    );
  }

  return result.data as SessionConfig;
}
