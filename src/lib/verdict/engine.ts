import { topicLabel } from '@/lib/session/labels';
import { getNamedBarForTopic } from './bars';
import {
  VERDICT_THRESHOLDS,
  type TopicVerdict,
  type VerdictEvidence,
  type VerdictInput,
} from './types';

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Calculates a pure, deterministic Readiness Verdict for a curriculum topic.
 *
 * Requirements:
 * - 0 external side effects, 0 DB imports, 0 LLM calls
 * - Calibrated against canonical senior NamedBar
 * - Transparent calibration status and real outcome sample size
 * - Small-sample bias enforced via session volume and strict zero-gap floor
 * - Specific, concrete, non-implied blocking reason
 */
export function calculateTopicVerdict(input: VerdictInput): TopicVerdict {
  const {
    topicId,
    topicTitle = topicLabel(topicId),
    concepts,
    measuredSessions,
    outcomes = [],
    now = new Date(),
  } = input;

  const namedBar = getNamedBarForTopic(topicId);

  // 1. Analyze concept proficiencies
  const totalCount = concepts.length;
  const assessedConcepts = concepts.filter((c) => c.assessed);
  const assessedCount = assessedConcepts.length;
  const coveragePercent =
    totalCount > 0 ? Math.round((assessedCount / totalCount) * 100) : 0;

  const topicScore =
    assessedCount > 0
      ? Math.round(
          (assessedConcepts.reduce((acc, c) => acc + c.score, 0) /
            assessedCount) *
            10,
        ) / 10
      : null;

  const failingConcepts = assessedConcepts
    .map((c) => ({
      id: c.conceptId,
      title: c.title,
      score: Math.round(c.score * 10) / 10,
    }))
    .filter((c) => c.score < VERDICT_THRESHOLDS.MIN_CONCEPT_SCORE_FLOOR)
    .sort((a, b) => a.score - b.score);

  // 2. Analyze measured sessions
  const measuredSessionCount = measuredSessions.length;

  let averageSessionScore: number | null = null;
  let lowestDimension: {
    name: 'correctness' | 'depth' | 'tradeoffs' | 'communication';
    averageScore: number;
  } | null = null;
  let recentScoreDelta: number | null = null;
  let isRegression = false;

  if (measuredSessionCount > 0) {
    const totalScore = measuredSessions.reduce((acc, s) => acc + s.score, 0);
    averageSessionScore =
      Math.round((totalScore / measuredSessionCount) * 10) / 10;

    // Dimension averages
    const dimTotals = {
      correctness: 0,
      depth: 0,
      tradeoffs: 0,
      communication: 0,
    };
    for (const s of measuredSessions) {
      dimTotals.correctness += s.dimensions.correctness;
      dimTotals.depth += s.dimensions.depth;
      dimTotals.tradeoffs += s.dimensions.tradeoffs;
      dimTotals.communication += s.dimensions.communication;
    }

    const dimAverages = {
      correctness:
        Math.round((dimTotals.correctness / measuredSessionCount) * 10) / 10,
      depth: Math.round((dimTotals.depth / measuredSessionCount) * 10) / 10,
      tradeoffs:
        Math.round((dimTotals.tradeoffs / measuredSessionCount) * 10) / 10,
      communication:
        Math.round((dimTotals.communication / measuredSessionCount) * 10) / 10,
    };

    const dims: Array<
      ['correctness' | 'depth' | 'tradeoffs' | 'communication', number]
    > = [
      ['correctness', dimAverages.correctness],
      ['depth', dimAverages.depth],
      ['tradeoffs', dimAverages.tradeoffs],
      ['communication', dimAverages.communication],
    ];
    dims.sort((a, b) => a[1] - b[1]);

    lowestDimension = {
      name: dims[0][0],
      averageScore: dims[0][1],
    };

    if (measuredSessionCount >= 2) {
      const earliest = measuredSessions[0].score;
      const latest = measuredSessions[measuredSessionCount - 1].score;
      recentScoreDelta = Math.round((latest - earliest) * 10) / 10;
      isRegression = recentScoreDelta < VERDICT_THRESHOLDS.MAX_REGRESSION_DELTA;
    }
  }

  // 3. Calibration state & real outcome sample size
  const topicOutcomes = outcomes.filter(
    (o) => !o.topicId || o.topicId === topicId,
  );
  const sampleSize = topicOutcomes.length;
  const calibrationStatus =
    sampleSize >= VERDICT_THRESHOLDS.CALIBRATION_MIN_OUTCOMES
      ? 'calibrated'
      : 'uncalibrated';

  const calibrationLabel =
    calibrationStatus === 'calibrated'
      ? `Calibrated · based on ${sampleSize} real outcome${sampleSize === 1 ? '' : 's'}`
      : `Uncalibrated · based on ${sampleSize} real outcome${sampleSize === 1 ? '' : 's'}`;

  let accuracyPercent: number | null = null;
  if (sampleSize > 0) {
    let matches = 0;
    for (const o of topicOutcomes) {
      const actualOutcome = o.passed ? 'PASS' : 'NOT_READY';
      if (o.standingVerdict === actualOutcome) {
        matches++;
      }
    }
    accuracyPercent = Math.round((matches / sampleSize) * 100);
  }

  const evidence: VerdictEvidence = {
    assessedCount,
    totalCount,
    coveragePercent,
    topicScore,
    measuredSessionCount,
    averageSessionScore,
    failingConcepts,
    lowestDimension,
    recentScoreDelta,
    isRegression,
  };

  // 4. Senior Criteria Evaluation
  const hasSufficientCoverage =
    coveragePercent >= VERDICT_THRESHOLDS.MIN_COVERAGE_PERCENT;
  const hasZeroGapsInQueue = failingConcepts.length === 0;
  const meetsTopicProficiency =
    topicScore !== null &&
    topicScore >= VERDICT_THRESHOLDS.MIN_TOPIC_PROFICIENCY;
  const hasSufficientSessions =
    measuredSessionCount >= VERDICT_THRESHOLDS.MIN_MEASURED_SESSIONS;
  const meetsSessionScore =
    averageSessionScore !== null &&
    averageSessionScore >= VERDICT_THRESHOLDS.MIN_SESSION_AVG_SCORE;
  const meetsDimensionFloor =
    lowestDimension === null ||
    lowestDimension.averageScore >= VERDICT_THRESHOLDS.MIN_SESSION_AVG_SCORE;
  const hasNoRegression = !isRegression;

  const isPass =
    hasSufficientCoverage &&
    hasZeroGapsInQueue &&
    meetsTopicProficiency &&
    hasSufficientSessions &&
    meetsSessionScore &&
    meetsDimensionFloor &&
    hasNoRegression;

  if (isPass) {
    return {
      topicId,
      topicTitle,
      namedBar,
      status: 'PASS',
      blockingReason: null,
      calibration: {
        status: calibrationStatus,
        sampleSize,
        label: calibrationLabel,
        accuracyPercent,
      },
      evidence,
      evaluatedAt: now,
    };
  }

  // 5. Prioritized Blocking Reason Generation (Concrete, non-implied)
  let blockingReason: string;

  if (assessedCount === 0) {
    blockingReason = `Zero concepts have been assessed in ${topicTitle}.`;
  } else if (!hasSufficientCoverage) {
    const unassessedCount = totalCount - assessedCount;
    blockingReason = `Insufficient topic coverage: ${unassessedCount} of ${totalCount} concepts remain unassessed in an interview.`;
  } else if (!hasZeroGapsInQueue) {
    if (failingConcepts.length === 1) {
      blockingReason = `1 concept below senior standard: ${failingConcepts[0].title} (${failingConcepts[0].score.toFixed(1)}).`;
    } else if (failingConcepts.length === 2) {
      blockingReason = `2 concepts below senior standard: ${failingConcepts[0].title} (${failingConcepts[0].score.toFixed(1)}) and ${failingConcepts[1].title} (${failingConcepts[1].score.toFixed(1)}).`;
    } else {
      blockingReason = `${failingConcepts.length} concepts below senior standard, led by ${failingConcepts[0].title} (${failingConcepts[0].score.toFixed(1)}) and ${failingConcepts[1].title} (${failingConcepts[1].score.toFixed(1)}).`;
    }
  } else if (!hasSufficientSessions) {
    blockingReason = `Insufficient full interview evidence: ${measuredSessionCount} of ${VERDICT_THRESHOLDS.MIN_MEASURED_SESSIONS} required measured sessions completed.`;
  } else if (!meetsDimensionFloor && lowestDimension) {
    blockingReason = `${capitalize(lowestDimension.name)} dimension consistently below senior bar (${lowestDimension.averageScore.toFixed(1)} / 10 across ${measuredSessionCount} measured sessions).`;
  } else if (!meetsSessionScore) {
    blockingReason = `Average interview score (${averageSessionScore?.toFixed(1)} / 10) does not meet the senior bar of ${VERDICT_THRESHOLDS.MIN_SESSION_AVG_SCORE.toFixed(1)}.`;
  } else if (isRegression) {
    blockingReason = `Recent score regression detected: performance declined by ${Math.abs(recentScoreDelta!).toFixed(1)} points across measured sessions.`;
  } else if (!meetsTopicProficiency) {
    blockingReason = `Topic proficiency (${topicScore?.toFixed(1)} / 100) does not yet meet the senior bar of ${VERDICT_THRESHOLDS.MIN_TOPIC_PROFICIENCY.toFixed(1)}.`;
  } else {
    blockingReason = `Overall performance does not meet the senior bar for ${topicTitle}.`;
  }

  return {
    topicId,
    topicTitle,
    namedBar,
    status: 'NOT_READY',
    blockingReason,
    calibration: {
      status: calibrationStatus,
      sampleSize,
      label: calibrationLabel,
      accuracyPercent,
    },
    evidence,
    evaluatedAt: now,
  };
}
