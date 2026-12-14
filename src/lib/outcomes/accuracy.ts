import { topicLabel } from '@/lib/session/labels';
import {
  VERDICT_THRESHOLDS,
  type RealInterviewOutcome,
  type VerdictStatus,
} from '@/lib/verdict/types';
import type {
  AccuracySampleState,
  AccuracyTimelinePoint,
  OutcomeErrorKind,
  PredictionAccuracySummary,
  RealInterviewOutcomeRecord,
  TopicAccuracyBreakdown,
} from './types';

export function classifyOutcomeMatch(
  standingVerdict: VerdictStatus,
  passed: boolean,
): { matched: boolean; errorKind: OutcomeErrorKind } {
  const predictedPass = standingVerdict === 'PASS';
  if (predictedPass === passed) {
    return { matched: true, errorKind: 'match' };
  }
  if (predictedPass && !passed) {
    return { matched: false, errorKind: 'false_pass' };
  }
  return { matched: false, errorKind: 'false_not_ready' };
}

export function classifySampleState(sampleSize: number): AccuracySampleState {
  if (sampleSize <= 0) return 'empty';
  if (sampleSize === 1) return 'single';
  if (sampleSize < VERDICT_THRESHOLDS.CALIBRATION_MIN_OUTCOMES) {
    return 'small_sample';
  }
  return 'calibrated';
}

/**
 * Projects stored multi-topic outcome records onto a single topic using
 * that topic's frozen standing verdict snapshot at record time.
 */
export function projectTopicOutcomes(
  records: RealInterviewOutcomeRecord[],
  topicId: string,
): RealInterviewOutcome[] {
  return records
    .filter((record) => record.topicIds.includes(topicId))
    .map((record) => ({
      id: record.id,
      userId: record.userId,
      topicId,
      date: record.date,
      passed: record.passed,
      standingVerdict:
        record.topicVerdicts[topicId]?.status ?? record.standingVerdict,
      notes: record.notes,
    }));
}

/**
 * Pure prediction accuracy derivation over recorded real interview outcomes.
 * Zero DB or LLM dependencies.
 *
 * Rules:
 * - Never fabricates a hit rate from a single outcome (`hitRatePercent` and
 *   `cumulativeAccuracyPercent` are strictly `null` when sampleSize < 2).
 * - Preserves asymmetric error counts (`falsePasses` vs `falseNotReadies`).
 */
export function calculatePredictionAccuracy(
  records: RealInterviewOutcomeRecord[],
): PredictionAccuracySummary {
  const chronological = [...records].sort((a, b) => {
    const dateDiff = a.date.getTime() - b.date.getTime();
    if (dateDiff !== 0) return dateDiff;
    const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (createdDiff !== 0) return createdDiff;
    return a.id.localeCompare(b.id);
  });

  let matches = 0;
  let falsePasses = 0;
  let falseNotReadies = 0;

  const topicAccum = new Map<
    string,
    {
      sampleSize: number;
      matches: number;
      falsePasses: number;
      falseNotReadies: number;
    }
  >();

  const timeline: AccuracyTimelinePoint[] = chronological.map((record, idx) => {
    const { matched, errorKind } = classifyOutcomeMatch(
      record.standingVerdict,
      record.passed,
    );

    if (matched) matches++;
    else if (errorKind === 'false_pass') falsePasses++;
    else falseNotReadies++;

    const cumulativeTotal = idx + 1;
    const cumulativeAccuracyPercent =
      cumulativeTotal >= 2
        ? Math.round((matches / cumulativeTotal) * 100)
        : null;

    const seenTopics = new Set<string>();
    for (const tid of record.topicIds) {
      if (seenTopics.has(tid)) continue;
      seenTopics.add(tid);

      const topicStatus =
        record.topicVerdicts[tid]?.status ?? record.standingVerdict;
      const topicClassification = classifyOutcomeMatch(
        topicStatus,
        record.passed,
      );
      const entry = topicAccum.get(tid) ?? {
        sampleSize: 0,
        matches: 0,
        falsePasses: 0,
        falseNotReadies: 0,
      };
      entry.sampleSize++;
      if (topicClassification.matched) entry.matches++;
      else if (topicClassification.errorKind === 'false_pass') {
        entry.falsePasses++;
      } else {
        entry.falseNotReadies++;
      }
      topicAccum.set(tid, entry);
    }

    return {
      outcomeId: record.id,
      index: idx + 1,
      date: record.date,
      topicIds: record.topicIds,
      standingVerdict: record.standingVerdict,
      passed: record.passed,
      matched,
      errorKind,
      cumulativeTotal,
      cumulativeMatches: matches,
      cumulativeAccuracyPercent,
    };
  });

  const sampleSize = chronological.length;
  const sampleState = classifySampleState(sampleSize);
  const hitRatePercent =
    sampleSize >= 2 ? Math.round((matches / sampleSize) * 100) : null;

  const byTopic: TopicAccuracyBreakdown[] = Array.from(topicAccum.entries())
    .map(([topicId, stats]) => ({
      topicId,
      topicTitle: topicLabel(topicId),
      sampleSize: stats.sampleSize,
      matches: stats.matches,
      falsePasses: stats.falsePasses,
      falseNotReadies: stats.falseNotReadies,
      hitRatePercent:
        stats.sampleSize >= 2
          ? Math.round((stats.matches / stats.sampleSize) * 100)
          : null,
    }))
    .sort((a, b) => {
      if (b.sampleSize !== a.sampleSize) return b.sampleSize - a.sampleSize;
      return a.topicTitle.localeCompare(b.topicTitle);
    });

  return {
    sampleSize,
    sampleState,
    calibrationThreshold: VERDICT_THRESHOLDS.CALIBRATION_MIN_OUTCOMES,
    matches,
    mismatches: sampleSize - matches,
    falsePasses,
    falseNotReadies,
    hitRatePercent,
    timeline,
    byTopic,
  };
}
