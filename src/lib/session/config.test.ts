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
    expect(parsed).toEqual(input);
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
  it('attaches default difficulty and practice false to user input', () => {
    const config = createSessionConfig({
      topic: 'frontend-internals',
      style: 'big tech',
      length: 'deep',
    });

    expect(config).toEqual({
      topic: 'frontend-internals',
      style: 'big tech',
      length: 'deep',
      difficulty: DEFAULT_DIFFICULTY,
      practice: false,
    });
  });
});

describe('parseSessionConfig', () => {
  it('parses valid raw session configuration on read', () => {
    const raw = {
      topic: 'system-design',
      style: 'tough',
      length: 'quick',
      difficulty: 4,
      practice: true,
    };

    const parsed = parseSessionConfig(raw);
    expect(parsed).toEqual(raw);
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
