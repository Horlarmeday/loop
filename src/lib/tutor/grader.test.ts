import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanguageModel } from '@/lib/model/types';
import {
  articulationGradeJsonSchema,
  buildArticulationGraderPrompt,
  gradeArticulation,
  gradeQuizAnswer,
  parseGraderJson,
  quizGradeJsonSchema,
  TutorGraderError,
} from './grader';

describe('Tutor grader (Tier-1)', () => {
  const concept = {
    conceptId: 'cache-invalidation',
    title: 'Cache Invalidation & Freshness Policies',
    summary:
      'Techniques for maintaining cache consistency with durable databases.',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('strips markdown json fences cleanly in parseGraderJson', () => {
    const parsed = parseGraderJson('```json\n{"verdict":"STRONG"}\n```');
    expect(parsed).toEqual({ verdict: 'STRONG' });
  });

  it('builds articulation prompt anchored to senior tradeoffs and ~90s clarity', () => {
    const { system, messages } = buildArticulationGraderPrompt({
      concept,
      referenceAnswer: 'Use cache-aside with explicit invalidation on write.',
      userArticulation: 'We delete from cache when updating DB.',
    });

    expect(system).toContain('90 seconds');
    expect(system).toContain('STRONG');
    expect(system).toContain('SHAKY');
    expect(system).toContain('GAP');
    expect(system).toContain('cache-invalidation');
    expect(messages[0].content).toContain('We delete from cache');
  });

  it('grades articulation at temperature 0 with JSON schema and calculates cost', async () => {
    const generateMock = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        verdict: 'STRONG',
        missed: [],
        seniorWouldName: ['Dual-write race condition'],
        whatToCut: [],
        gapReason: null,
        summary: 'Concise and tradeoff-aware.',
      }),
      usage: { tokensIn: 1000, tokensOut: 200 },
    });

    const fakeModel: LanguageModel = {
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      generate: generateMock,
      async *stream() {
        return null;
      },
    };

    const result = await gradeArticulation({
      concept,
      referenceAnswer: 'Cache-aside invalidation.',
      userArticulation: 'Cache-aside deletes keys on write with TTL fallback.',
      modelOverride: fakeModel,
    });

    expect(generateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        temperature: 0,
        schema: articulationGradeJsonSchema,
      }),
    );
    expect(result.grade.verdict).toBe('STRONG');
    expect(result.attempts).toBe(1);
    expect(result.tokensIn).toBe(1000);
    expect(result.tokensOut).toBe(200);
    expect(result.costUsd).toBeGreaterThan(0);
  });

  it('retries once on malformed JSON and succeeds on attempt 2 accumulating tokens', async () => {
    const generateMock = vi
      .fn()
      .mockResolvedValueOnce({
        text: 'not valid json',
        usage: { tokensIn: 500, tokensOut: 50 },
      })
      .mockResolvedValueOnce({
        text: JSON.stringify({
          verdict: 'SHAKY',
          missingOrWrong: 'Did not mention TTL bound.',
          deeperNuance: null,
          summary: 'Partially accurate.',
        }),
        usage: { tokensIn: 600, tokensOut: 80 },
      });

    const fakeModel: LanguageModel = {
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      generate: generateMock,
      async *stream() {
        return null;
      },
    };

    const result = await gradeQuizAnswer({
      concept,
      questionPrompt: 'Why add a TTL to invalidated keys?',
      modelAnswer: 'As a safety net if an invalidation event is dropped.',
      userAnswer: 'So keys expire.',
      modelOverride: fakeModel,
    });

    expect(generateMock).toHaveBeenCalledTimes(2);
    expect(generateMock.mock.calls[0][0].schema).toBe(quizGradeJsonSchema);
    expect(result.grade.verdict).toBe('SHAKY');
    expect(result.attempts).toBe(2);
    expect(result.tokensIn).toBe(1100);
    expect(result.tokensOut).toBe(130);
  });

  it('throws TutorGraderError with accumulated usage when both attempts fail validation', async () => {
    const generateMock = vi.fn().mockResolvedValue({
      text: JSON.stringify({ verdict: 'INVALID_ENUM' }),
      usage: { tokensIn: 400, tokensOut: 40 },
    });

    const fakeModel: LanguageModel = {
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      generate: generateMock,
      async *stream() {
        return null;
      },
    };

    await expect(
      gradeArticulation({
        concept,
        referenceAnswer: 'Ref',
        userArticulation: 'Attempt',
        modelOverride: fakeModel,
      }),
    ).rejects.toMatchObject({
      name: 'TutorGraderError',
      attempts: 2,
      tokensIn: 800,
      tokensOut: 80,
    });

    expect(TutorGraderError).toBeDefined();
  });
});
