import { describe, expect, it, vi } from 'vitest';
import {
  createReportSchema,
  parseRawReportJson,
  sanitizeReport,
} from './schema';

describe('Evaluator Schema (Tier-1)', () => {
  const inScopeConcepts = [
    'cache-invalidation',
    'cdn-caching',
    'db-indexing',
  ] as const;

  const validReportData = {
    dimensions: {
      correctness: 8,
      depth: 7,
      tradeoffs: 8,
      communication: 9,
    },
    strengths: [
      {
        conceptId: 'cache-invalidation',
        note: 'Clearly explained write-through and cache expiration strategies.',
      },
    ],
    gaps: [
      {
        conceptId: 'db-indexing',
        severity: 'medium' as const,
        note: 'Did not address B-tree index maintenance overhead on high-write workloads.',
      },
    ],
    modelAnswer:
      'A senior answer starts by defining cache-invalidation models...',
    overall: 8,
  };

  describe('createReportSchema', () => {
    it('validates a well-formed report with in-scope concept IDs', () => {
      const schema = createReportSchema(inScopeConcepts);
      const parsed = schema.parse(validReportData);

      expect(parsed.dimensions.correctness).toBe(8);
      expect(parsed.strengths[0].conceptId).toBe('cache-invalidation');
      expect(parsed.gaps[0].conceptId).toBe('db-indexing');
      expect(parsed.overall).toBe(8);
    });

    it('rejects a hallucinated conceptId not in session scope', () => {
      const schema = createReportSchema(inScopeConcepts);
      const withHallucination = {
        ...validReportData,
        strengths: [
          {
            conceptId: 'caching-strategies', // Fabricated / hallucinated
            note: 'Good caching discussion',
          },
        ],
      };

      const result = schema.safeParse(withHallucination);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toEqual([
          'strengths',
          0,
          'conceptId',
        ]);
      }
    });

    it('rejects a hallucinated conceptId in gaps', () => {
      const schema = createReportSchema(inScopeConcepts);
      const withHallucination = {
        ...validReportData,
        gaps: [
          {
            conceptId: 'quantum-computing', // Fabricated
            severity: 'high',
            note: 'Missed quantum entanglement in cache sync',
          },
        ],
      };

      const result = schema.safeParse(withHallucination);
      expect(result.success).toBe(false);
    });

    it('rejects strengths exceeding max 5 items', () => {
      const schema = createReportSchema(inScopeConcepts);
      const with6Strengths = {
        ...validReportData,
        strengths: Array(6).fill({
          conceptId: 'cache-invalidation',
          note: 'Valid note',
        }),
      };

      const result = schema.safeParse(with6Strengths);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toMatch(/5/);
      }
    });

    it('rejects dimension scores below 1 or above 10', () => {
      const schema = createReportSchema(inScopeConcepts);

      expect(
        schema.safeParse({
          ...validReportData,
          dimensions: { ...validReportData.dimensions, correctness: 0 },
        }).success,
      ).toBe(false);

      expect(
        schema.safeParse({
          ...validReportData,
          dimensions: { ...validReportData.dimensions, depth: 11 },
        }).success,
      ).toBe(false);

      expect(
        schema.safeParse({
          ...validReportData,
          dimensions: { ...validReportData.dimensions, tradeoffs: 7.5 },
        }).success,
      ).toBe(false);
    });

    it('requires at least one concept in scope', () => {
      expect(() => createReportSchema([])).toThrow(/at least one/);
    });
  });

  describe('parseRawReportJson', () => {
    it('parses raw JSON string', () => {
      const parsed = parseRawReportJson(JSON.stringify(validReportData));
      expect(parsed).toEqual(validReportData);
    });

    it('strips markdown ```json code fences', () => {
      const fenced = '```json\n' + JSON.stringify(validReportData) + '\n```';
      const parsed = parseRawReportJson(fenced);
      expect(parsed).toEqual(validReportData);
    });

    it('extracts JSON surrounded by conversational preamble and postscript', () => {
      const wrapped =
        'Here is the requested evaluation report:\n```json\n' +
        JSON.stringify(validReportData) +
        '\n```\nHope this helps with your preparation!';
      const parsed = parseRawReportJson(wrapped);
      expect(parsed).toEqual(validReportData);
    });

    it('extracts raw JSON object with leading conversational text without fences', () => {
      const rawWithPreamble =
        'Evaluation output: ' + JSON.stringify(validReportData);
      const parsed = parseRawReportJson(rawWithPreamble);
      expect(parsed).toEqual(validReportData);
    });

    it('throws SyntaxError on malformed JSON', () => {
      expect(() => parseRawReportJson('not json')).toThrow(SyntaxError);
    });
  });

  describe('sanitizeReport', () => {
    it('drops and logs hallucinated concept IDs while keeping valid ones', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const rawWithHallucinations = {
        dimensions: {
          correctness: 7,
          depth: 6,
          tradeoffs: 7,
          communication: 8,
        },
        strengths: [
          {
            conceptId: 'cache-invalidation', // valid
            note: 'Strong cache talk',
          },
          {
            conceptId: 'caching-strategies', // hallucinated
            note: 'Hallucinated concept note',
          },
        ],
        gaps: [
          {
            conceptId: 'distributed-transactions', // hallucinated
            severity: 'high',
            note: 'Hallucinated gap note',
          },
          {
            conceptId: 'db-indexing', // valid
            severity: 'low',
            note: 'Valid gap note',
          },
        ],
        modelAnswer: 'Model answer text...',
        overall: 7,
      };

      const { report, droppedStrengths, droppedGaps } = sanitizeReport(
        rawWithHallucinations,
        inScopeConcepts,
      );

      // Dropped items captured
      expect(droppedStrengths).toHaveLength(1);
      expect(droppedStrengths[0].conceptId).toBe('caching-strategies');
      expect(droppedGaps).toHaveLength(1);
      expect(droppedGaps[0].conceptId).toBe('distributed-transactions');

      // Warning logged
      expect(warnSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('caching-strategies'),
      );
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('distributed-transactions'),
      );

      // Report retains only valid concept IDs and all dimensions
      expect(report.strengths).toEqual([
        {
          conceptId: 'cache-invalidation',
          note: 'Strong cache talk',
        },
      ]);
      expect(report.gaps).toEqual([
        {
          conceptId: 'db-indexing',
          severity: 'low',
          note: 'Valid gap note',
        },
      ]);
      expect(report.overall).toBe(7);
      expect(report.dimensions.correctness).toBe(7);

      warnSpy.mockRestore();
    });

    it('caps strengths to at most 5 items and records dropped items', () => {
      const rawWith7Strengths = {
        ...validReportData,
        strengths: Array(7).fill({
          conceptId: 'cache-invalidation',
          note: 'Valid note',
        }),
      };

      const { report, droppedStrengths } = sanitizeReport(
        rawWith7Strengths,
        inScopeConcepts,
      );
      expect(report.strengths).toHaveLength(5);
      expect(droppedStrengths).toHaveLength(2);
    });

    it('throws if required dimension scores are missing or invalid', () => {
      const invalid = {
        dimensions: {
          correctness: 0, // invalid (< 1)
          depth: 7,
          tradeoffs: 7,
          communication: 8,
        },
        strengths: [],
        gaps: [],
        modelAnswer: 'ans',
        overall: 5,
      };

      expect(() => sanitizeReport(invalid, inScopeConcepts)).toThrow();
    });
  });
});
