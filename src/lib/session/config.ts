import { z } from 'zod';
import { SEED_TOPIC_IDS } from '@/lib/interview/questions';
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

/**
 * User-facing input schema.
 * Users select topic, style, and length.
 * Difficulty is system-owned ([[adr-0009]]) and strictly disallowed in user input.
 */
export const sessionConfigInputSchema = z
  .object({
    topic: z.enum(SEED_TOPIC_IDS, {
      message: `Topic must be one of: ${SEED_TOPIC_IDS.join(', ')}`,
    }),
    style: z.enum(SESSION_STYLES, {
      message: "Style must be 'startup', 'big tech', or 'tough'",
    }),
    length: z.enum(SESSION_LENGTHS, {
      message: "Length must be 'quick', 'standard', or 'deep'",
    }),
    practice: z.boolean().default(false),
  })
  .strict();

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
    topic: z.enum(SEED_TOPIC_IDS),
    style: z.enum(SESSION_STYLES),
    length: z.enum(SESSION_LENGTHS),
    difficulty: z.number().int().min(1).max(5).default(DEFAULT_DIFFICULTY),
    // ! No default: `practice` also lives as a Session column and drives the
    // ! Readiness Verdict exclusion ([[adr-0009]]). Defaulting a missing value to
    // ! false would let a practice row silently read as a scored one.
    practice: z.boolean(),
    probeBudget: z.number().int().min(0).optional(),
    turnCap: z.number().int().min(1).optional(),
  })
  .transform((data) => {
    const limits = DEFAULT_LIMITS_BY_LENGTH[data.length];
    return {
      ...data,
      probeBudget: data.probeBudget ?? limits.probeBudget,
      turnCap: data.turnCap ?? limits.turnCap,
    };
  });

/**
 * Builds a validated SessionConfig from user input, attaching system-owned
 * default difficulty, practice flag, probeBudget, and turnCap.
 */
export function createSessionConfig(input: unknown): SessionConfig {
  const parsedInput = sessionConfigInputSchema.parse(input);
  const limits = DEFAULT_LIMITS_BY_LENGTH[parsedInput.length];
  return sessionConfigSchema.parse({
    ...parsedInput,
    difficulty: parsedInput.practice ? PRACTICE_DIFFICULTY : DEFAULT_DIFFICULTY,
    probeBudget: limits.probeBudget,
    turnCap: limits.turnCap,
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
