import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DIFFICULTY,
  SessionConfigError,
  createSessionConfig,
  parseSessionConfig,
  sessionConfigInputSchema,
} from './config';

describe('sessionConfigInputSchema', () => {
  it('accepts valid input with topic, style, and length', () => {
    const input = {
      topic: 'system-design',
      style: 'startup',
      length: 'standard',
    };
    const parsed = sessionConfigInputSchema.parse(input);
    expect(parsed).toEqual({ ...input, practice: false, baseline: false });
  });

  it('rejects user-selected difficulty to preserve verdict integrity (ADR-0009)', () => {
    const input = {
      topic: 'system-design',
      style: 'startup',
      length: 'standard',
      difficulty: 1, // User attempting to pick easy session
    };
    expect(() => sessionConfigInputSchema.parse(input)).toThrow();
  });

  it('accepts an explicit practice opt-in and defaults it to false', () => {
    const optedIn = sessionConfigInputSchema.parse({
      topic: 'system-design',
      style: 'startup',
      length: 'standard',
      practice: true,
    });
    expect(optedIn.practice).toBe(true);

    const omitted = sessionConfigInputSchema.parse({
      topic: 'system-design',
      style: 'startup',
      length: 'standard',
    });
    expect(omitted.practice).toBe(false);
  });

  it('rejects invalid style or length values', () => {
    expect(() =>
      sessionConfigInputSchema.parse({
        topic: 'postgres',
        style: 'casual',
        length: 'standard',
      }),
    ).toThrow();

    expect(() =>
      sessionConfigInputSchema.parse({
        topic: 'postgres',
        style: 'startup',
        length: 'infinite',
      }),
    ).toThrow();
  });

  it('rejects empty or whitespace-only topic', () => {
    expect(() =>
      sessionConfigInputSchema.parse({
        topic: '   ',
        style: 'startup',
        length: 'quick',
      }),
    ).toThrow();
  });

  it('rejects a topic with no seed question at the perimeter', () => {
    expect(() =>
      sessionConfigInputSchema.parse({
        topic: 'quantum-computing',
        style: 'startup',
        length: 'quick',
      }),
    ).toThrow();
  });
});

describe('createSessionConfig', () => {
  it('attaches default difficulty, practice false, probeBudget, and turnCap to user input', () => {
    const configDeep = createSessionConfig({
      topic: 'frontend-internals',
      style: 'big tech',
      length: 'deep',
    });

    expect(configDeep).toEqual({
      topic: 'frontend-internals',
      style: 'big tech',
      length: 'deep',
      difficulty: DEFAULT_DIFFICULTY,
      systemDifficulty: DEFAULT_DIFFICULTY,
      practice: false,
      baseline: false,
      probeBudget: 3,
      turnCap: 26,
    });

    const configQuick = createSessionConfig({
      topic: 'system-design',
      style: 'startup',
      length: 'quick',
    });
    expect(configQuick.probeBudget).toBe(1);
    expect(configQuick.turnCap).toBe(8);

    const configStandard = createSessionConfig({
      topic: 'postgres',
      style: 'tough',
      length: 'standard',
    });
    expect(configStandard.probeBudget).toBe(2);
    expect(configStandard.turnCap).toBe(16);
  });
});

describe('createSessionConfig — practice ([[adr-0009]])', () => {
  it('runs a practice session below the default difficulty', () => {
    const practice = createSessionConfig({
      topic: 'system-design',
      style: 'startup',
      length: 'quick',
      practice: true,
    });

    expect(practice.practice).toBe(true);
    expect(practice.difficulty).toBeLessThan(DEFAULT_DIFFICULTY);
  });

  it('leaves a normal session at the default difficulty', () => {
    const normal = createSessionConfig({
      topic: 'system-design',
      style: 'startup',
      length: 'quick',
    });

    expect(normal.practice).toBe(false);
    expect(normal.difficulty).toBe(DEFAULT_DIFFICULTY);
  });

  it('still refuses a user-supplied difficulty on a practice session', () => {
    expect(() =>
      createSessionConfig({
        topic: 'system-design',
        style: 'startup',
        length: 'quick',
        practice: true,
        difficulty: 1,
      }),
    ).toThrow();
  });
});

describe('parseSessionConfig', () => {
  it('parses valid raw session configuration on read and derives limits if omitted', () => {
    const raw = {
      topic: 'system-design',
      style: 'tough',
      length: 'quick',
      difficulty: 4,
      practice: true,
    };

    const parsed = parseSessionConfig(raw);
    expect(parsed).toEqual({
      ...raw,
      systemDifficulty: raw.difficulty,
      baseline: false,
      probeBudget: 1,
      turnCap: 8,
    });
  });

  it('preserves explicitly stored probeBudget and turnCap on read', () => {
    const rawWithLimits = {
      topic: 'system-design',
      style: 'tough',
      length: 'quick',
      difficulty: 4,
      practice: true,
      probeBudget: 3,
      turnCap: 20,
    };

    const parsed = parseSessionConfig(rawWithLimits);
    expect(parsed).toEqual({
      ...rawWithLimits,
      systemDifficulty: rawWithLimits.difficulty,
      baseline: false,
    });
  });

  it('defaults difficulty if omitted in raw config', () => {
    const raw = {
      topic: 'behavioral',
      style: 'startup',
      length: 'standard',
      practice: false,
    };

    const parsed = parseSessionConfig(raw);
    expect(parsed.difficulty).toBe(3);
  });

  it('refuses to assume a missing practice flag means a scored session', () => {
    // practice drives the Readiness Verdict exclusion ([[adr-0009]]); defaulting
    // it to false would silently score a practice session.
    expect(() =>
      parseSessionConfig({
        topic: 'behavioral',
        style: 'startup',
        length: 'standard',
      }),
    ).toThrowError(SessionConfigError);
  });

  it('rejects a topic outside the seeded question bank', () => {
    expect(() =>
      parseSessionConfig({
        topic: 'quantum-computing',
        style: 'startup',
        length: 'standard',
        practice: false,
      }),
    ).toThrowError(SessionConfigError);
  });

  it('fails loudly with MISSING_CONFIG if raw config is null or undefined', () => {
    expect(() => parseSessionConfig(null)).toThrowError(SessionConfigError);
    expect(() => parseSessionConfig(null)).toThrow(/missing/i);

    expect(() => parseSessionConfig(undefined)).toThrowError(
      SessionConfigError,
    );
  });

  it('fails loudly with STALE_CONFIG if raw config has invalid or outdated fields', () => {
    const staleConfig = {
      topic: 'system-design',
      style: 'unrecognized-style-from-old-version',
      length: 'standard',
    };

    expect(() => parseSessionConfig(staleConfig)).toThrowError(
      SessionConfigError,
    );

    try {
      parseSessionConfig(staleConfig);
      expect.unreachable('Should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SessionConfigError);
      const configErr = err as SessionConfigError;
      expect(configErr.code).toBe('STALE_CONFIG');
      expect(configErr.message).toContain('invalid or stale');
    }
  });

  it('fails loudly when difficulty is outside 1..5 range', () => {
    const badDifficulty = {
      topic: 'system-design',
      style: 'startup',
      length: 'standard',
      difficulty: 10,
    };

    expect(() => parseSessionConfig(badDifficulty)).toThrowError(
      SessionConfigError,
    );
  });
});

describe('baseline session config', () => {
  it('accepts valid baseline input and enforces fixed constraints', () => {
    const baselineInput = {
      baseline: true,
      activeTopics: ['system-design', 'postgres'],
    };

    const parsed = sessionConfigInputSchema.parse(baselineInput);
    expect(parsed.baseline).toBe(true);
    expect(parsed.activeTopics).toEqual(['system-design', 'postgres']);
    expect(parsed.practice).toBe(false);

    const config = createSessionConfig(baselineInput);
    expect(config).toEqual({
      topic: 'baseline',
      style: 'big tech',
      length: 'quick',
      difficulty: DEFAULT_DIFFICULTY,
      systemDifficulty: DEFAULT_DIFFICULTY,
      practice: false,
      baseline: true,
      activeTopics: ['system-design', 'postgres'],
      probeBudget: 1,
      turnCap: 16,
    });
  });

  it('rejects baseline session with practice: true', () => {
    expect(() =>
      sessionConfigInputSchema.parse({
        baseline: true,
        activeTopics: ['system-design'],
        practice: true,
      }),
    ).toThrow(/practice/);
  });

  it('rejects baseline session with empty activeTopics', () => {
    expect(() =>
      sessionConfigInputSchema.parse({
        baseline: true,
        activeTopics: [],
      }),
    ).toThrow(/active topic/);
  });

  it('rejects baseline session with invalid topic IDs in activeTopics', () => {
    expect(() =>
      sessionConfigInputSchema.parse({
        baseline: true,
        activeTopics: ['invalid-topic'],
      }),
    ).toThrow();
  });

  it('parses stored baseline configuration correctly', () => {
    const rawBaseline = {
      topic: 'baseline',
      style: 'big tech',
      length: 'quick',
      difficulty: 3,
      practice: false,
      baseline: true,
      activeTopics: ['system-design', 'backend-rest-apis'],
    };

    const parsed = parseSessionConfig(rawBaseline);
    expect(parsed).toEqual({
      ...rawBaseline,
      systemDifficulty: DEFAULT_DIFFICULTY,
      probeBudget: 1,
      turnCap: 16,
    });
  });

  it('rejects stored baseline configuration missing activeTopics', () => {
    const invalidRawBaseline = {
      topic: 'baseline',
      style: 'big tech',
      length: 'quick',
      difficulty: 3,
      practice: false,
      baseline: true,
    };

    expect(() => parseSessionConfig(invalidRawBaseline)).toThrow(
      SessionConfigError,
    );
  });
});

describe('system-owned difficulty & practice mode ([[adr-0009]])', () => {
  it('applies derived systemDifficulty when provided to createSessionConfig', () => {
    const config = createSessionConfig(
      {
        topic: 'system-design',
        style: 'tough',
        length: 'standard',
      },
      { systemDifficulty: 4 },
    );

    expect(config.difficulty).toBe(4);
    expect(config.systemDifficulty).toBe(4);
    expect(config.practice).toBe(false);
  });

  it('steps down difficulty for practice sessions while recording systemDifficulty', () => {
    const config = createSessionConfig(
      {
        topic: 'system-design',
        style: 'tough',
        length: 'standard',
        practice: true,
      },
      { systemDifficulty: 4 },
    );

    // Stepped down by 1 level: 4 -> 3
    expect(config.difficulty).toBe(3);
    expect(config.systemDifficulty).toBe(4);
    expect(config.practice).toBe(true);
  });

  it('clamps practice difficulty at floor 1 when systemDifficulty is 1', () => {
    const config = createSessionConfig(
      {
        topic: 'system-design',
        style: 'startup',
        length: 'quick',
        practice: true,
      },
      { systemDifficulty: 1 },
    );

    expect(config.difficulty).toBe(1);
    expect(config.systemDifficulty).toBe(1);
    expect(config.practice).toBe(true);
  });

  it('parses and preserves systemDifficulty on read', () => {
    const raw = {
      topic: 'system-design',
      style: 'big tech',
      length: 'standard',
      difficulty: 3,
      systemDifficulty: 4,
      practice: true,
      probeBudget: 2,
      turnCap: 16,
    };

    const parsed = parseSessionConfig(raw);
    expect(parsed.difficulty).toBe(3);
    expect(parsed.systemDifficulty).toBe(4);
  });

  it('rejects invalid systemDifficulty outside 1..5 in parseSessionConfig', () => {
    expect(() =>
      parseSessionConfig({
        topic: 'system-design',
        style: 'big tech',
        length: 'standard',
        difficulty: 3,
        systemDifficulty: 6,
        practice: false,
      }),
    ).toThrowError(SessionConfigError);

    expect(() =>
      parseSessionConfig({
        topic: 'system-design',
        style: 'big tech',
        length: 'standard',
        difficulty: 3,
        systemDifficulty: 0,
        practice: false,
      }),
    ).toThrowError(SessionConfigError);
  });

  it('defaults practice difficulty to 2 and preserves systemDifficulty 3 when options are omitted', () => {
    const config = createSessionConfig({
      topic: 'system-design',
      style: 'startup',
      length: 'quick',
      practice: true,
    });
    expect(config.difficulty).toBe(2);
    expect(config.systemDifficulty).toBe(3);
    expect(config.practice).toBe(true);
  });

  it('falls back to difficulty on read when systemDifficulty is omitted in legacy config', () => {
    const legacyRaw = {
      topic: 'system-design',
      style: 'big tech',
      length: 'standard',
      difficulty: 4,
      practice: false,
    };
    const parsed = parseSessionConfig(legacyRaw);
    expect(parsed.difficulty).toBe(4);
    expect(parsed.systemDifficulty).toBe(4);
  });

  it('enforces baseline difficulty 3 and systemDifficulty 3 on createSessionConfig', () => {
    const config = createSessionConfig(
      {
        baseline: true,
        activeTopics: ['system-design'],
      },
      { systemDifficulty: 5 },
    );
    expect(config.difficulty).toBe(3);
    expect(config.systemDifficulty).toBe(3);
  });

  it('rejects systemDifficulty passed in user input schema', () => {
    expect(() =>
      sessionConfigInputSchema.parse({
        topic: 'system-design',
        style: 'big tech',
        length: 'standard',
        systemDifficulty: 4,
      }),
    ).toThrow();
  });
});
