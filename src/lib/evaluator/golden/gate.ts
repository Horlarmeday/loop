import { authoredConcepts } from '../../curriculum/data';
import { getModel } from '../../model';
import { ModelUnavailableError, type LanguageModel } from '../../model/types';
import type { TopicId } from '../../session/labels';
import { evaluateTranscript } from '../evaluate-transcript';
import type {
  EvaluatorConceptScope,
  EvaluatorResult,
  ReportData,
} from '../types';
import { checkCurrentRubricAnchors } from './anchors';
import {
  DEFAULT_VARIANCE_RUNS,
  DIMENSION_KEYS,
  MAX_VARIANCE_SPREAD,
  MIN_RANKING_GAP,
} from './bands';
import { getGoldenFixturesForTopics } from './fixtures';
import type {
  BandingResult,
  ConceptSignalResult,
  DimensionVariance,
  GoldenGateReport,
  GoldenQuality,
  GoldenTranscriptFixture,
  TopicGateResult,
  TopicRankingResult,
  TranscriptGateResult,
  VarianceSummary,
} from './types';

function computeSeriesVariance(
  scores: number[],
  maxAllowedSpread: number,
): DimensionVariance {
  if (scores.length === 0) {
    return {
      scores: [],
      min: 0,
      max: 0,
      mean: 0,
      spread: 0,
      passed: false,
    };
  }
  const min = Math.min(...scores);
  const max = Math.max(...scores);
  const sum = scores.reduce((acc, val) => acc + val, 0);
  const mean = Number((sum / scores.length).toFixed(2));
  const spread = max - min;
  return {
    scores,
    min,
    max,
    mean,
    spread,
    passed: spread <= maxAllowedSpread,
  };
}

/**
 * Evaluates run-to-run score stability across all 4 dimensions and `overall`.
 * Fails if any dimension or `overall` has `max - min > maxAllowedSpread` (default 1).
 */
export function computeVarianceSummary(
  reports: readonly ReportData[],
  maxAllowedSpread: number = MAX_VARIANCE_SPREAD,
): VarianceSummary {
  const dimensions = {
    correctness: computeSeriesVariance(
      reports.map((r) => r.dimensions.correctness),
      maxAllowedSpread,
    ),
    depth: computeSeriesVariance(
      reports.map((r) => r.dimensions.depth),
      maxAllowedSpread,
    ),
    tradeoffs: computeSeriesVariance(
      reports.map((r) => r.dimensions.tradeoffs),
      maxAllowedSpread,
    ),
    communication: computeSeriesVariance(
      reports.map((r) => r.dimensions.communication),
      maxAllowedSpread,
    ),
  };

  const overall = computeSeriesVariance(
    reports.map((r) => r.overall),
    maxAllowedSpread,
  );

  const passed =
    reports.length > 0 &&
    overall.passed &&
    DIMENSION_KEYS.every((key) => dimensions[key].passed);

  return {
    runs: reports.length,
    maxAllowedSpread,
    dimensions,
    overall,
    passed,
  };
}

function evaluateBanding(
  fixture: GoldenTranscriptFixture,
  reports: readonly ReportData[],
): BandingResult {
  const [minBand, maxBand] = fixture.expectedOverallBand;
  const overallScores = reports.map((r) => r.overall);
  const outOfBandScores = overallScores.filter(
    (score) => score < minBand || score > maxBand,
  );
  return {
    expectedBand: fixture.expectedOverallBand,
    overallScores,
    outOfBandScores,
    passed: overallScores.length > 0 && outOfBandScores.length === 0,
  };
}

function evaluateConceptSignal(
  fixture: GoldenTranscriptFixture,
  reports: readonly ReportData[],
): ConceptSignalResult {
  const expectedConceptIds =
    fixture.quality === 'strong'
      ? fixture.expectedStrengthConceptIds
      : fixture.quality === 'weak'
        ? fixture.expectedGapConceptIds
        : [];

  if (expectedConceptIds.length === 0) {
    const observed = Array.from(
      new Set(
        reports.flatMap((r) => [
          ...r.strengths.map((s) => s.conceptId),
          ...r.gaps.map((g) => g.conceptId),
        ]),
      ),
    );
    return {
      expectedConceptIds,
      matchedRunCount: reports.length,
      requiredRunCount: reports.length,
      observedConceptIds: observed,
      passed: reports.length > 0,
    };
  }

  const expectedSet = new Set(expectedConceptIds);
  const requiredRunCount = Math.floor(reports.length / 2) + 1;

  const observedSet = new Set<string>();
  let matchedRunCount = 0;

  for (const report of reports) {
    const entries =
      fixture.quality === 'strong' ? report.strengths : report.gaps;
    let matchedInRun = false;
    for (const entry of entries) {
      observedSet.add(entry.conceptId);
      if (expectedSet.has(entry.conceptId)) {
        matchedInRun = true;
      }
    }
    if (matchedInRun) {
      matchedRunCount++;
    }
  }

  return {
    expectedConceptIds,
    matchedRunCount,
    requiredRunCount,
    observedConceptIds: Array.from(observedSet),
    passed: reports.length > 0 && matchedRunCount >= requiredRunCount,
  };
}

/**
 * Evaluates variance, banding, concept-id integrity, and concept signals for a
 * single golden transcript across its repeated runs.
 */
export function evaluateTranscriptGate(
  fixture: GoldenTranscriptFixture,
  runs: readonly EvaluatorResult[],
  opts?: { maxAllowedSpread?: number },
): TranscriptGateResult {
  const maxAllowedSpread = opts?.maxAllowedSpread ?? MAX_VARIANCE_SPREAD;
  const reports = runs.map((r) => r.report);

  const variance = computeVarianceSummary(reports, maxAllowedSpread);
  const banding = evaluateBanding(fixture, reports);
  const conceptSignal = evaluateConceptSignal(fixture, reports);
  const hallucinationsDropped = runs.reduce(
    (sum, r) => sum + r.droppedStrengths.length + r.droppedGaps.length,
    0,
  );

  const failures: string[] = [];

  if (!variance.passed) {
    for (const key of DIMENSION_KEYS) {
      const dim = variance.dimensions[key];
      if (!dim.passed) {
        failures.push(
          `${fixture.id} dimension "${key}" spread ${dim.spread} (${dim.scores.join(',')}) exceeds +/-${maxAllowedSpread}`,
        );
      }
    }
    if (!variance.overall.passed) {
      failures.push(
        `${fixture.id} overall spread ${variance.overall.spread} (${variance.overall.scores.join(',')}) exceeds +/-${maxAllowedSpread}`,
      );
    }
  }

  if (!banding.passed) {
    const [minBand, maxBand] = banding.expectedBand;
    failures.push(
      `${fixture.id} overall scores [${banding.overallScores.join(',')}] fell outside expected band [${minBand}, ${maxBand}]`,
    );
  }

  if (hallucinationsDropped > 0) {
    failures.push(
      `${fixture.id} dropped ${hallucinationsDropped} hallucinated conceptId(s)`,
    );
  }

  if (!conceptSignal.passed) {
    failures.push(
      `${fixture.id} matched expected concept signal in ${conceptSignal.matchedRunCount}/${reports.length} runs (required ${conceptSignal.requiredRunCount}); observed [${conceptSignal.observedConceptIds.join(', ')}]`,
    );
  }

  const tokensIn = runs.reduce((sum, r) => sum + r.tokensIn, 0);
  const tokensOut = runs.reduce((sum, r) => sum + r.tokensOut, 0);
  const costUsd = runs.reduce((sum, r) => sum + r.costUsd, 0);

  return {
    fixtureId: fixture.id,
    topicId: fixture.topicId,
    quality: fixture.quality,
    title: fixture.title,
    runs: [...runs],
    reports,
    variance,
    banding,
    conceptSignal,
    hallucinationsDropped,
    tokensIn,
    tokensOut,
    costUsd,
    passed: failures.length === 0,
    failures,
  };
}

function meanDimensionAverage(reports: readonly ReportData[]): number | null {
  if (reports.length === 0) return null;
  const total = reports.reduce((sum, r) => {
    const avg =
      (r.dimensions.correctness +
        r.dimensions.depth +
        r.dimensions.tradeoffs +
        r.dimensions.communication) /
      4;
    return sum + avg;
  }, 0);
  return Number((total / reports.length).toFixed(2));
}

/**
 * Verifies that within a topic, the evaluator strictly ranks strong > mediocre > weak
 * with sufficient separation and matching dimension-average ordering.
 */
export function evaluateTopicRanking(
  topicId: TopicId,
  transcriptResults: readonly TranscriptGateResult[],
  minRequiredMargin: number = MIN_RANKING_GAP,
): TopicRankingResult {
  const byQuality = new Map<GoldenQuality, TranscriptGateResult>();
  for (const res of transcriptResults) {
    byQuality.set(res.quality, res);
  }

  const strong = byQuality.get('strong');
  const mediocre = byQuality.get('mediocre');
  const weak = byQuality.get('weak');

  const meanOverallByQuality: Record<GoldenQuality, number | null> = {
    strong: strong ? strong.variance.overall.mean : null,
    mediocre: mediocre ? mediocre.variance.overall.mean : null,
    weak: weak ? weak.variance.overall.mean : null,
  };

  const meanDimensionAverageByQuality: Record<GoldenQuality, number | null> = {
    strong: strong ? meanDimensionAverage(strong.reports) : null,
    mediocre: mediocre ? meanDimensionAverage(mediocre.reports) : null,
    weak: weak ? meanDimensionAverage(weak.reports) : null,
  };

  const failures: string[] = [];
  if (!strong || !mediocre || !weak) {
    failures.push(
      `Topic "${topicId}" requires strong, mediocre, and weak fixtures for ranking`,
    );
    return {
      topicId,
      meanOverallByQuality,
      meanDimensionAverageByQuality,
      strongVsMediocreMargin: null,
      mediocreVsWeakMargin: null,
      minRequiredMargin,
      strictOrderPassed: false,
      marginPassed: false,
      dimensionOrderPassed: false,
      passed: false,
      failures,
    };
  }

  const sMean = meanOverallByQuality.strong!;
  const mMean = meanOverallByQuality.mediocre!;
  const wMean = meanOverallByQuality.weak!;

  const strongVsMediocreMargin = Number((sMean - mMean).toFixed(2));
  const mediocreVsWeakMargin = Number((mMean - wMean).toFixed(2));

  const strictOrderPassed = sMean > mMean && mMean > wMean;
  const marginPassed =
    strongVsMediocreMargin >= minRequiredMargin &&
    mediocreVsWeakMargin >= minRequiredMargin;

  const sDim = meanDimensionAverageByQuality.strong!;
  const mDim = meanDimensionAverageByQuality.mediocre!;
  const wDim = meanDimensionAverageByQuality.weak!;
  const dimensionOrderPassed = sDim > mDim && mDim > wDim;

  if (!strictOrderPassed) {
    failures.push(
      `Topic "${topicId}" failed strict overall ranking: strong=${sMean}, mediocre=${mMean}, weak=${wMean}`,
    );
  } else if (!marginPassed) {
    failures.push(
      `Topic "${topicId}" ranking margin below ${minRequiredMargin}: strong-mediocre=${strongVsMediocreMargin}, mediocre-weak=${mediocreVsWeakMargin}`,
    );
  }

  if (!dimensionOrderPassed) {
    failures.push(
      `Topic "${topicId}" failed dimension-average ordering: strong=${sDim}, mediocre=${mDim}, weak=${wDim}`,
    );
  }

  return {
    topicId,
    meanOverallByQuality,
    meanDimensionAverageByQuality,
    strongVsMediocreMargin,
    mediocreVsWeakMargin,
    minRequiredMargin,
    strictOrderPassed,
    marginPassed,
    dimensionOrderPassed,
    passed: failures.length === 0,
    failures,
  };
}

function conceptsForTopic(topicId: TopicId): EvaluatorConceptScope[] {
  return authoredConcepts
    .filter((c) => c.topicId === topicId)
    .map((c) => ({
      id: c.id,
      title: c.title,
      summary: c.summary,
    }));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('Aborted'));
    };
    if (signal?.aborted) {
      clearTimeout(timer);
      reject(signal.reason ?? new Error('Aborted'));
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface GoldenGateProgressEvent {
  fixtureId: string;
  topicId: TopicId;
  quality: GoldenQuality;
  runIndex: number;
  totalRunsForFixture: number;
  completedCalls: number;
  totalCalls: number;
  result: EvaluatorResult;
}

export interface GoldenGateRetryEvent {
  fixtureId: string;
  runIndex: number;
  attempt: number;
  maxRetries: number;
  waitMs: number;
  message: string;
}

export interface RunGoldenGateOptions {
  topicIds?: readonly TopicId[];
  runsPerTranscript?: number;
  maxAllowedSpread?: number;
  minRankingGap?: number;
  modelOverride?: LanguageModel;
  delayMs?: number;
  maxTransientRetries?: number;
  retryBaseDelayMs?: number;
  signal?: AbortSignal;
  onProgress?: (event: GoldenGateProgressEvent) => void;
  onRetry?: (event: GoldenGateRetryEvent) => void;
}

function isRetryableUnavailableError(
  err: unknown,
): err is ModelUnavailableError {
  if (!(err instanceof ModelUnavailableError)) {
    return false;
  }
  if (
    err.status === 500 ||
    err.status === 502 ||
    err.status === 503 ||
    err.status === 529
  ) {
    return true;
  }
  return (
    err.quotaExhausted &&
    err.retryAfterSeconds !== undefined &&
    err.retryAfterSeconds <= 60
  );
}

/**
 * Executes the full Tier-2 golden transcript + variance gate using the
 * DB-free `evaluateTranscript` pipeline against live or injected models.
 */
export async function runGoldenGate(
  opts?: RunGoldenGateOptions,
): Promise<GoldenGateReport> {
  const runsPerTranscript = opts?.runsPerTranscript ?? DEFAULT_VARIANCE_RUNS;
  const maxAllowedSpread = opts?.maxAllowedSpread ?? MAX_VARIANCE_SPREAD;
  const minRankingGap = opts?.minRankingGap ?? MIN_RANKING_GAP;
  const delayMs = opts?.delayMs ?? 0;
  const maxTransientRetries = opts?.maxTransientRetries ?? 3;
  const retryBaseDelayMs = opts?.retryBaseDelayMs ?? 5000;
  const model = opts?.modelOverride ?? getModel('evaluator');

  const fixtures = getGoldenFixturesForTopics(opts?.topicIds);
  if (fixtures.length === 0) {
    throw new Error('No golden fixtures selected for evaluation gate');
  }

  const totalCalls = fixtures.length * runsPerTranscript;
  let completedCalls = 0;

  const byTopic = new Map<TopicId, GoldenTranscriptFixture[]>();
  for (const fixture of fixtures) {
    const list = byTopic.get(fixture.topicId) ?? [];
    list.push(fixture);
    byTopic.set(fixture.topicId, list);
  }

  const topicResults: TopicGateResult[] = [];
  let totalTokensIn = 0;
  let totalTokensOut = 0;
  let totalCostUsd = 0;

  for (const [topicId, topicFixtures] of byTopic.entries()) {
    const conceptsInScope = conceptsForTopic(topicId);
    const transcriptResults: TranscriptGateResult[] = [];

    for (const fixture of topicFixtures) {
      const runs: EvaluatorResult[] = [];

      for (let runIndex = 0; runIndex < runsPerTranscript; runIndex++) {
        if (completedCalls > 0 && delayMs > 0) {
          await sleep(delayMs, opts?.signal);
        }

        // ! Only transient provider availability (ModelUnavailableError 5xx or
        // ! short 429 <= 60s) is retried here. Validation, response, and
        // ! variance/banding failures are NEVER retried (ADR-0003).
        let evalResult: EvaluatorResult | undefined;
        for (let attempt = 0; ; attempt++) {
          try {
            evalResult = await evaluateTranscript({
              transcript: [...fixture.transcript],
              conceptsInScope,
              modelOverride: model,
              signal: opts?.signal,
            });
            break;
          } catch (err) {
            if (
              attempt < maxTransientRetries &&
              isRetryableUnavailableError(err)
            ) {
              const nextAttempt = attempt + 1;
              const waitMs =
                err.retryAfterSeconds !== undefined
                  ? (err.retryAfterSeconds + 2) * 1000
                  : retryBaseDelayMs * 2 ** attempt;
              opts?.onRetry?.({
                fixtureId: fixture.id,
                runIndex,
                attempt: nextAttempt,
                maxRetries: maxTransientRetries,
                waitMs,
                message: err.message,
              });
              await sleep(waitMs, opts?.signal);
              continue;
            }
            throw err;
          }
        }

        runs.push(evalResult);
        completedCalls++;
        totalTokensIn += evalResult.tokensIn;
        totalTokensOut += evalResult.tokensOut;
        totalCostUsd += evalResult.costUsd;

        opts?.onProgress?.({
          fixtureId: fixture.id,
          topicId: fixture.topicId,
          quality: fixture.quality,
          runIndex,
          totalRunsForFixture: runsPerTranscript,
          completedCalls,
          totalCalls,
          result: evalResult,
        });
      }

      transcriptResults.push(
        evaluateTranscriptGate(fixture, runs, { maxAllowedSpread }),
      );
    }

    const ranking = evaluateTopicRanking(
      topicId,
      transcriptResults,
      minRankingGap,
    );
    const topicPassed =
      transcriptResults.every((t) => t.passed) && ranking.passed;

    topicResults.push({
      topicId,
      transcripts: transcriptResults,
      ranking,
      passed: topicPassed,
    });
  }

  const rubricAnchors = checkCurrentRubricAnchors();
  const failures: string[] = [];

  if (!rubricAnchors.passed) {
    failures.push(...rubricAnchors.issues);
  }
  for (const topic of topicResults) {
    for (const t of topic.transcripts) {
      failures.push(...t.failures);
    }
    failures.push(...topic.ranking.failures);
  }

  return {
    generatedAt: new Date().toISOString(),
    model: {
      provider: model.provider,
      model: model.model,
    },
    runsPerTranscript,
    maxAllowedSpread,
    minRankingGap,
    rubricAnchors,
    topics: topicResults,
    totalCalls,
    totalTokensIn,
    totalTokensOut,
    totalCostUsd,
    passed: failures.length === 0,
    failures,
  };
}
