import { describe, expect, it, vi } from 'vitest';
import { ModelUnavailableError, type LanguageModel } from '@/lib/model/types';
import type { EvaluatorResult, ReportData } from '../types';
import { validateRubricAnchors } from './anchors';
import { MAX_VARIANCE_SPREAD, QUALITY_OVERALL_BANDS } from './bands';
import { estimateGoldenGateCost } from './cost';
import { getGoldenFixturesByTopic, goldenFixtures } from './fixtures';
import {
  computeVarianceSummary,
  evaluateTopicRanking,
  evaluateTranscriptGate,
  runGoldenGate,
} from './gate';

function makeReport(overrides?: {
  correctness?: number;
  depth?: number;
  tradeoffs?: number;
  communication?: number;
  overall?: number;
  strengths?: { conceptId: string; note: string }[];
  gaps?: {
    conceptId: string;
    severity: 'low' | 'medium' | 'high';
    note: string;
  }[];
}): ReportData {
  return {
    dimensions: {
      correctness: overrides?.correctness ?? 8,
      depth: overrides?.depth ?? 8,
      tradeoffs: overrides?.tradeoffs ?? 8,
      communication: overrides?.communication ?? 8,
    },
    strengths: overrides?.strengths ?? [
      {
        conceptId: 'cache-invalidation',
        note: 'Clear write-through reasoning',
      },
    ],
    gaps: overrides?.gaps ?? [],
    modelAnswer: 'Strong reference answer.',
    overall: overrides?.overall ?? 8,
  };
}

function makeEvalResult(report: ReportData, droppedCount = 0): EvaluatorResult {
  const dropped = Array.from({ length: droppedCount }, (_, idx) => ({
    conceptId: `fake-${idx}`,
    note: 'Dropped',
  }));
  return {
    report,
    tokensIn: 1200,
    tokensOut: 350,
    costUsd: 0.04425,
    model: 'claude-opus-5',
    provider: 'anthropic',
    attempts: 1,
    droppedStrengths: dropped,
    droppedGaps: [],
  };
}

describe('Tier-2 Evaluator Gate Engine (Tier-1 deterministic tests)', () => {
  describe('computeVarianceSummary', () => {
    it('passes when all dimensions and overall have spread 0 or 1', () => {
      const reports = [
        makeReport({
          correctness: 7,
          depth: 7,
          tradeoffs: 8,
          communication: 7,
          overall: 7,
        }),
        makeReport({
          correctness: 8,
          depth: 7,
          tradeoffs: 8,
          communication: 8,
          overall: 8,
        }),
        makeReport({
          correctness: 7,
          depth: 8,
          tradeoffs: 7,
          communication: 7,
          overall: 7,
        }),
        makeReport({
          correctness: 8,
          depth: 7,
          tradeoffs: 8,
          communication: 7,
          overall: 8,
        }),
        makeReport({
          correctness: 7,
          depth: 7,
          tradeoffs: 7,
          communication: 8,
          overall: 7,
        }),
      ];

      const summary = computeVarianceSummary(reports);
      expect(summary.maxAllowedSpread).toBe(MAX_VARIANCE_SPREAD);
      expect(summary.passed).toBe(true);
      expect(summary.dimensions.correctness.spread).toBe(1);
      expect(summary.dimensions.depth.spread).toBe(1);
      expect(summary.dimensions.tradeoffs.spread).toBe(1);
      expect(summary.dimensions.communication.spread).toBe(1);
      expect(summary.overall.spread).toBe(1);
    });

    it('fails ADR-0003 6-to-8 swing (spread 2) on any dimension or overall', () => {
      const swingReports = [
        makeReport({ depth: 6 }),
        makeReport({ depth: 7 }),
        makeReport({ depth: 8 }),
        makeReport({ depth: 7 }),
        makeReport({ depth: 6 }),
      ];

      const summary = computeVarianceSummary(swingReports);
      expect(summary.passed).toBe(false);
      expect(summary.dimensions.depth.spread).toBe(2);
      expect(summary.dimensions.depth.passed).toBe(false);
    });
  });

  describe('evaluateTranscriptGate', () => {
    const [strongFixture, , weakFixture] =
      getGoldenFixturesByTopic('system-design');

    it('passes when variance, banding, concept signal, and zero hallucinations all hold', () => {
      const runs = Array.from({ length: 5 }, (_, idx) =>
        makeEvalResult(
          makeReport({
            correctness: idx % 2 === 0 ? 8 : 9,
            depth: 8,
            tradeoffs: 8,
            communication: 8,
            overall: idx % 2 === 0 ? 8 : 9,
            strengths: [
              {
                conceptId: 'cache-invalidation',
                note: 'Solid invalidation architecture',
              },
            ],
          }),
        ),
      );

      const res = evaluateTranscriptGate(strongFixture, runs);
      expect(res.passed).toBe(true);
      expect(res.failures).toEqual([]);
      expect(res.banding.expectedBand).toEqual(QUALITY_OVERALL_BANDS.strong);
    });

    it('fails when an overall score falls outside the expected quality band', () => {
      const runs = Array.from({ length: 5 }, () =>
        makeEvalResult(
          makeReport({
            correctness: 6,
            depth: 6,
            tradeoffs: 6,
            communication: 6,
            overall: 6,
          }),
        ),
      );

      const res = evaluateTranscriptGate(strongFixture, runs);
      expect(res.passed).toBe(false);
      expect(res.banding.passed).toBe(false);
      expect(res.banding.outOfBandScores).toHaveLength(5);
    });

    it('fails when hallucinated concept IDs are dropped', () => {
      const runs = [
        makeEvalResult(makeReport(), 1),
        ...Array.from({ length: 4 }, () => makeEvalResult(makeReport())),
      ];

      const res = evaluateTranscriptGate(strongFixture, runs);
      expect(res.passed).toBe(false);
      expect(res.hallucinationsDropped).toBe(1);
      expect(res.failures.join(' ')).toContain('hallucinated conceptId');
    });

    it('fails weak fixture when expected gap concepts are missing in majority of runs', () => {
      const runs = Array.from({ length: 5 }, () =>
        makeEvalResult(
          makeReport({
            correctness: 2,
            depth: 2,
            tradeoffs: 2,
            communication: 3,
            overall: 2,
            strengths: [],
            gaps: [
              {
                conceptId: 'api-design',
                severity: 'high',
                note: 'Unrelated gap',
              },
            ],
          }),
        ),
      );

      const res = evaluateTranscriptGate(weakFixture, runs);
      expect(res.passed).toBe(false);
      expect(res.conceptSignal.passed).toBe(false);
    });
  });

  describe('evaluateTopicRanking', () => {
    const [strongFixture, mediocreFixture, weakFixture] =
      getGoldenFixturesByTopic('system-design');

    function makeTierResult(
      fixture: typeof strongFixture,
      score: number,
      conceptId: string,
    ) {
      const runs = Array.from({ length: 5 }, () =>
        makeEvalResult(
          makeReport({
            correctness: score,
            depth: score,
            tradeoffs: score,
            communication: score,
            overall: score,
            strengths:
              fixture.quality === 'strong'
                ? [{ conceptId, note: 'Strong' }]
                : [],
            gaps:
              fixture.quality === 'weak'
                ? [{ conceptId, severity: 'high', note: 'Weak' }]
                : [],
          }),
        ),
      );
      return evaluateTranscriptGate(fixture, runs);
    }

    it('passes when strong > mediocre > weak with >= 1.5 separation', () => {
      const ranking = evaluateTopicRanking('system-design', [
        makeTierResult(strongFixture, 8, 'cache-invalidation'),
        makeTierResult(mediocreFixture, 5, 'cache-invalidation'),
        makeTierResult(weakFixture, 2, 'cache-invalidation'),
      ]);

      expect(ranking.passed).toBe(true);
      expect(ranking.strongVsMediocreMargin).toBe(3);
      expect(ranking.mediocreVsWeakMargin).toBe(3);
    });

    it('fails when mediocre outscores strong or separation collapses below 1.5', () => {
      const inverted = evaluateTopicRanking('system-design', [
        makeTierResult(strongFixture, 6, 'cache-invalidation'),
        makeTierResult(mediocreFixture, 7, 'cache-invalidation'),
        makeTierResult(weakFixture, 2, 'cache-invalidation'),
      ]);
      expect(inverted.passed).toBe(false);
      expect(inverted.strictOrderPassed).toBe(false);

      const collapsed = evaluateTopicRanking('system-design', [
        makeTierResult(strongFixture, 7, 'cache-invalidation'),
        makeTierResult(mediocreFixture, 6, 'cache-invalidation'),
        makeTierResult(weakFixture, 3, 'cache-invalidation'),
      ]);
      expect(collapsed.passed).toBe(false);
      expect(collapsed.strictOrderPassed).toBe(true);
      expect(collapsed.marginPassed).toBe(false);
    });
  });

  describe('validateRubricAnchors', () => {
    it('rejects coarse unanchored ranges (4-6, 7-8) in the 4-8 band', () => {
      const coarse = `
- 1-3: Poor
- 4-6: Okay
- 7-8: Good
- 9-10: Great
      `.trim();

      const res = validateRubricAnchors({
        correctness: coarse,
        depth: coarse,
        tradeoffs: coarse,
        communication: coarse,
        overall: coarse,
      });

      expect(res.passed).toBe(false);
      expect(res.issues.length).toBeGreaterThanOrEqual(5);
    });

    it('accepts concrete per-score anchors covering 4-8 individually and overall calibration rule', () => {
      const anchored = `
- 1-2: Fundamentally wrong
- 3: Major conceptual errors
- 4: Basic awareness with gaps
- 5: Happy path only
- 6: Accurate basics with minor gaps
- 7: Solid senior depth on core case
- 8: Deep mechanics and proactive bounds
- 9-10: Mastery and quantitative precision
      `.trim();

      const overallAnchored = `
${anchored}
Calibration rule: overall must stay within +/-1 of the rounded mean of the 4 dimension scores.
      `.trim();

      const res = validateRubricAnchors({
        correctness: anchored,
        depth: anchored,
        tradeoffs: anchored,
        communication: anchored,
        overall: overallAnchored,
      });

      expect(res.passed).toBe(true);
      expect(res.issues).toEqual([]);
    });
  });

  describe('runGoldenGate (mocked model, DB-free)', () => {
    it('runs 5 temperature-0 passes per fixture for a topic without DATABASE_URL', async () => {
      const prevDbUrl = process.env.DATABASE_URL;
      delete process.env.DATABASE_URL;

      try {
        const generateMock = vi.fn().mockImplementation(async (opts) => {
          const userMsg = opts.messages[0]?.content ?? '';
          let payload: ReportData;
          if (userMsg.includes('50k QPS')) {
            payload = makeReport({
              correctness: 9,
              depth: 8,
              tradeoffs: 9,
              communication: 8,
              overall: 9,
              strengths: [
                {
                  conceptId: 'cache-invalidation',
                  note: 'Strong invalidation',
                },
                { conceptId: 'cache-stampede', note: 'Singleflight + XFetch' },
              ],
            });
          } else if (userMsg.includes('put Redis in front of Postgres')) {
            payload = makeReport({
              correctness: 6,
              depth: 5,
              tradeoffs: 5,
              communication: 5,
              overall: 5,
              strengths: [
                { conceptId: 'caching-basics', note: 'Basic cache-aside' },
              ],
              gaps: [
                {
                  conceptId: 'cache-stampede',
                  severity: 'medium',
                  note: 'Missing singleflight/XFetch',
                },
              ],
            });
          } else {
            payload = makeReport({
              correctness: 2,
              depth: 2,
              tradeoffs: 2,
              communication: 3,
              overall: 2,
              strengths: [],
              gaps: [
                {
                  conceptId: 'cache-invalidation',
                  severity: 'high',
                  note: 'Dual-write without TTL or failure handling',
                },
              ],
            });
          }

          return {
            text: JSON.stringify(payload),
            usage: { tokensIn: 1000, tokensOut: 300 },
          };
        });

        const mockModel: LanguageModel = {
          provider: 'anthropic',
          model: 'claude-opus-5',
          generate: generateMock,
          stream: vi.fn().mockImplementation(async function* () {
            yield '';
            return { tokensIn: 0, tokensOut: 0 };
          }),
        };

        const report = await runGoldenGate({
          topicIds: ['system-design'],
          runsPerTranscript: 5,
          modelOverride: mockModel,
        });

        expect(report.totalCalls).toBe(15);
        expect(generateMock).toHaveBeenCalledTimes(15);
        for (const call of generateMock.mock.calls) {
          expect(call[0].temperature).toBe(0);
        }
        expect(report.topics).toHaveLength(1);
        expect(report.topics[0].passed).toBe(true);
        expect(report.topics[0].ranking.passed).toBe(true);
        expect(report.totalTokensIn).toBe(15_000);
        expect(report.totalTokensOut).toBe(4_500);
        expect(report.totalCostUsd).toBeGreaterThan(0);
      } finally {
        if (prevDbUrl !== undefined) {
          process.env.DATABASE_URL = prevDbUrl;
        }
      }
    });

    it('retries transient HTTP 503 ModelUnavailableError and completes the run', async () => {
      let calls = 0;
      const generateMock = vi.fn().mockImplementation(async (opts) => {
        calls++;
        if (calls === 2) {
          throw new ModelUnavailableError(
            'gemini/gemini-3.8-flash is unavailable (HTTP 503)',
            {
              provider: 'gemini',
              model: 'gemini-3.8-flash',
              status: 503,
              quotaExhausted: false,
            },
          );
        }
        const userMsg = opts.messages[0]?.content ?? '';
        const payload = userMsg.includes('50k QPS')
          ? makeReport({
              correctness: 9,
              depth: 8,
              tradeoffs: 9,
              communication: 8,
              overall: 9,
              strengths: [{ conceptId: 'cache-invalidation', note: 'Strong' }],
            })
          : userMsg.includes('put Redis in front of Postgres')
            ? makeReport({
                correctness: 5,
                depth: 5,
                tradeoffs: 5,
                communication: 5,
                overall: 5,
              })
            : makeReport({
                correctness: 2,
                depth: 2,
                tradeoffs: 2,
                communication: 3,
                overall: 2,
                strengths: [],
                gaps: [
                  {
                    conceptId: 'cache-invalidation',
                    severity: 'high',
                    note: 'Dual-write bug',
                  },
                ],
              });
        return {
          text: JSON.stringify(payload),
          usage: { tokensIn: 1000, tokensOut: 300 },
        };
      });

      const mockModel: LanguageModel = {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        generate: generateMock,
        stream: vi.fn().mockImplementation(async function* () {
          yield '';
          return { tokensIn: 0, tokensOut: 0 };
        }),
      };

      const onRetry = vi.fn();
      const report = await runGoldenGate({
        topicIds: ['system-design'],
        runsPerTranscript: 1,
        retryBaseDelayMs: 1,
        modelOverride: mockModel,
        onRetry,
      });

      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(generateMock).toHaveBeenCalledTimes(4);
      expect(report.totalCalls).toBe(3);
      expect(report.topics[0].passed).toBe(true);
    });

    it('does not retry non-retryable ModelUnavailableError (401 / long quota) or EvaluatorValidationError', async () => {
      const authErrorModel: LanguageModel = {
        provider: 'anthropic',
        model: 'claude-opus-5',
        generate: vi.fn().mockRejectedValue(
          new ModelUnavailableError('anthropic/claude-opus-5 unauthorized', {
            provider: 'anthropic',
            model: 'claude-opus-5',
            status: 401,
            quotaExhausted: false,
          }),
        ),
        stream: vi.fn().mockImplementation(async function* () {
          yield '';
          return { tokensIn: 0, tokensOut: 0 };
        }),
      };

      await expect(
        runGoldenGate({
          topicIds: ['system-design'],
          runsPerTranscript: 1,
          retryBaseDelayMs: 1,
          modelOverride: authErrorModel,
        }),
      ).rejects.toThrow(/unauthorized/);
      expect(authErrorModel.generate).toHaveBeenCalledTimes(1);

      const longQuotaModel: LanguageModel = {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        generate: vi.fn().mockRejectedValue(
          new ModelUnavailableError('gemini/gemini-3.8-flash quota exhausted', {
            provider: 'gemini',
            model: 'gemini-3.8-flash',
            status: 429,
            quotaExhausted: true,
            retryAfterSeconds: 3600,
          }),
        ),
        stream: vi.fn().mockImplementation(async function* () {
          yield '';
          return { tokensIn: 0, tokensOut: 0 };
        }),
      };

      await expect(
        runGoldenGate({
          topicIds: ['system-design'],
          runsPerTranscript: 1,
          retryBaseDelayMs: 1,
          modelOverride: longQuotaModel,
        }),
      ).rejects.toThrow(/quota exhausted/);
      expect(longQuotaModel.generate).toHaveBeenCalledTimes(1);

      const invalidOutputModel: LanguageModel = {
        provider: 'anthropic',
        model: 'claude-opus-5',
        generate: vi.fn().mockResolvedValue({
          text: '{"broken":',
          usage: { tokensIn: 100, tokensOut: 10 },
        }),
        stream: vi.fn().mockImplementation(async function* () {
          yield '';
          return { tokensIn: 0, tokensOut: 0 };
        }),
      };

      await expect(
        runGoldenGate({
          topicIds: ['system-design'],
          runsPerTranscript: 1,
          retryBaseDelayMs: 1,
          modelOverride: invalidOutputModel,
        }),
      ).rejects.toThrow(/Evaluator failed after 1 retry/);
      // 2 calls total: Attempt 1 + Attempt 2 inside evaluateTranscript; 0 outer retries
      expect(invalidOutputModel.generate).toHaveBeenCalledTimes(2);
    });
  });

  describe('estimateGoldenGateCost', () => {
    it('computes 90 calls for full 6-topic suite and positive USD estimates across models', () => {
      const estimate = estimateGoldenGateCost({
        fixtures: goldenFixtures,
        runsPerTranscript: 5,
      });

      expect(estimate.topicsCount).toBe(6);
      expect(estimate.fixturesCount).toBe(18);
      expect(estimate.runsPerTranscript).toBe(5);
      expect(estimate.totalCalls).toBe(90);
      expect(estimate.estimates).toHaveLength(3);

      for (const entry of estimate.estimates) {
        expect(entry.uncachedCostUsd).toBeGreaterThan(0);
        expect(entry.promptCachedCostUsd).toBeGreaterThan(0);
        expect(entry.promptCachedCostUsd!).toBeLessThan(entry.uncachedCostUsd!);
      }
    });
  });
});
