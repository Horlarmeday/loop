import { describe, expect, it, vi } from 'vitest';
import type { ChatMessage, LanguageModel } from '@/lib/model/types';
import {
  evaluateTranscript,
  EvaluatorValidationError,
} from './evaluate-transcript';
import type { EvaluatorConceptScope } from './types';

describe('evaluateTranscript (DB-free, Tier-1)', () => {
  const conceptsInScope: EvaluatorConceptScope[] = [
    {
      id: 'cache-invalidation',
      title: 'Cache Invalidation',
      summary: 'TTLs, write-through, and event-driven invalidation.',
    },
    {
      id: 'db-indexing',
      title: 'Database Indexing',
      summary: 'B-tree vs hash indexes and query plans.',
    },
  ];

  const transcript: ChatMessage[] = [
    { role: 'assistant', content: 'Explain cache invalidation strategies.' },
    {
      role: 'user',
      content:
        'We use cache-aside with explicit delete on write and a 60s TTL.',
    },
  ];

  const validReportJson = JSON.stringify({
    dimensions: {
      correctness: 8,
      depth: 7,
      tradeoffs: 8,
      communication: 8,
    },
    strengths: [
      {
        conceptId: 'cache-invalidation',
        note: 'Explained cache-aside and TTL fallback clearly',
      },
    ],
    gaps: [
      {
        conceptId: 'db-indexing',
        severity: 'low',
        note: 'Did not discuss index impact of cold cache misses',
      },
    ],
    modelAnswer: 'A senior answer starts with staleness bounds...',
    overall: 8,
  });

  function createMockModel(
    responses: { text: string; tokensIn?: number; tokensOut?: number }[],
  ): LanguageModel {
    let callIndex = 0;
    return {
      provider: 'anthropic',
      model: 'claude-opus-5',
      generate: vi.fn().mockImplementation(async () => {
        const res = responses[callIndex++] ?? responses[responses.length - 1];
        return {
          text: res.text,
          usage: {
            tokensIn: res.tokensIn ?? 400,
            tokensOut: res.tokensOut ?? 150,
          },
        };
      }),
      stream: vi.fn().mockImplementation(async function* () {
        yield 'unused';
        return { tokensIn: 0, tokensOut: 0 };
      }),
    };
  }

  it('evaluates cleanly without DATABASE_URL at temperature 0', async () => {
    const prevDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      const model = createMockModel([
        { text: validReportJson, tokensIn: 1000, tokensOut: 300 },
      ]);

      const result = await evaluateTranscript({
        transcript,
        conceptsInScope,
        modelOverride: model,
      });

      expect(result.attempts).toBe(1);
      expect(result.report.overall).toBe(8);
      expect(result.tokensIn).toBe(1000);
      expect(result.tokensOut).toBe(300);
      expect(result.costUsd).toBeGreaterThan(0);
      expect(model.generate).toHaveBeenCalledWith(
        expect.objectContaining({ temperature: 0 }),
      );
    } finally {
      if (prevDbUrl !== undefined) {
        process.env.DATABASE_URL = prevDbUrl;
      }
    }
  });

  it('recovers on retry when attempt 1 fails schema validation', async () => {
    const invalidJson = JSON.stringify({
      dimensions: { correctness: 12 },
      strengths: [],
      gaps: [],
      modelAnswer: 'ans',
      overall: 7,
    });

    const model = createMockModel([
      { text: invalidJson, tokensIn: 500, tokensOut: 40 },
      { text: validReportJson, tokensIn: 700, tokensOut: 200 },
    ]);

    const result = await evaluateTranscript({
      transcript,
      conceptsInScope,
      modelOverride: model,
    });

    expect(result.attempts).toBe(2);
    expect(result.tokensIn).toBe(1200);
    expect(result.tokensOut).toBe(240);
    expect(model.generate).toHaveBeenCalledTimes(2);
  });

  it('drops and logs hallucinated conceptIds on attempt 2', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const hallucinated = JSON.stringify({
      ...JSON.parse(validReportJson),
      strengths: [
        { conceptId: 'cache-invalidation', note: 'Valid' },
        { conceptId: 'fake-concept', note: 'Hallucinated' },
      ],
    });

    const model = createMockModel([
      { text: hallucinated },
      { text: hallucinated },
    ]);

    try {
      const result = await evaluateTranscript({
        transcript,
        conceptsInScope,
        modelOverride: model,
      });

      expect(result.attempts).toBe(2);
      expect(result.report.strengths).toEqual([
        { conceptId: 'cache-invalidation', note: 'Valid' },
      ]);
      expect(result.droppedStrengths).toEqual([
        { conceptId: 'fake-concept', note: 'Hallucinated' },
      ]);
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('throws EvaluatorValidationError with accumulated usage when attempt 2 fails', async () => {
    const model = createMockModel([
      { text: '{"broken":', tokensIn: 300, tokensOut: 10 },
      { text: '{"still-broken":', tokensIn: 450, tokensOut: 15 },
    ]);

    await expect(
      evaluateTranscript({
        transcript,
        conceptsInScope,
        modelOverride: model,
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(EvaluatorValidationError);
      const valErr = err as EvaluatorValidationError;
      expect(valErr.attempts).toBe(2);
      expect(valErr.tokensIn).toBe(750);
      expect(valErr.tokensOut).toBe(25);
      expect(valErr.lastError).toContain('Attempt 1:');
      expect(valErr.lastError).toContain('Attempt 2:');
      return true;
    });
  });

  it('rejects empty transcript or empty conceptsInScope', async () => {
    const model = createMockModel([{ text: validReportJson }]);

    await expect(
      evaluateTranscript({
        transcript: [],
        conceptsInScope,
        modelOverride: model,
      }),
    ).rejects.toThrow(/empty transcript/);

    await expect(
      evaluateTranscript({
        transcript,
        conceptsInScope: [],
        modelOverride: model,
      }),
    ).rejects.toThrow(/conceptsInScope/);
  });
});
