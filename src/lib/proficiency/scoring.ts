import type { GapSeverity, ReportData } from '@/lib/evaluator/types';
import {
  BASELINE_SCORE,
  EVIDENCE_FACTORS,
  type ArticulationOutcome,
  type ConceptProficiencyState,
  type QuizOutcome,
  type Sm2Outcome,
  type TopicReadinessResult,
} from './types';

/**
 * Calculates a proportional bounded delta toward the upper bound (100) or lower bound (0).
 *
 * - Positive (correct/strength): score moves toward 100 by `(100 - score) * k_eff`
 * - Negative (wrong/gap): score moves toward 0 by `- (score * k_eff)`
 * - Unapproved question modifier: k is halved per ADR-0001
 * - Pure arithmetic, strictly clamps output between [0, 100]
 */
export function calculateProportionalDelta(
  currentScore: number,
  k: number,
  isPositive: boolean,
  isApproved = true,
): { newScore: number; delta: number } {
  const effectiveK = isApproved ? k : k / 2;

  let delta: number;
  if (isPositive) {
    delta = (100 - currentScore) * effectiveK;
  } else {
    delta = -(currentScore * effectiveK);
  }

  const rawScore = currentScore + delta;
  const newScore = Math.max(0, Math.min(100, rawScore));

  return { newScore, delta };
}

/**
 * Returns the proportional delta factor k corresponding to interview gap severity.
 */
export function getGapEvidenceFactor(severity: GapSeverity): number {
  switch (severity) {
    case 'high':
      return EVIDENCE_FACTORS.INTERVIEW_GAP_HIGH;
    case 'medium':
      return EVIDENCE_FACTORS.INTERVIEW_GAP_MEDIUM;
    case 'low':
      return EVIDENCE_FACTORS.INTERVIEW_GAP_LOW;
  }
}

/**
 * Applies a quiz outcome to a single concept proficiency state.
 * Transitions `assessed: false -> true` and uses BASELINE_SCORE (50.0) if unassessed.
 */
export function applyQuizOutcome(
  state: ConceptProficiencyState | undefined,
  outcome: QuizOutcome,
): ConceptProficiencyState & { delta: number } {
  const currentScore = state?.assessed ? state.score : BASELINE_SCORE;
  const k = outcome.correct
    ? EVIDENCE_FACTORS.QUIZ_CORRECT
    : EVIDENCE_FACTORS.QUIZ_WRONG;

  const { newScore, delta } = calculateProportionalDelta(
    currentScore,
    k,
    outcome.correct,
    outcome.isApproved ?? true,
  );

  return {
    ...state,
    score: newScore,
    assessed: true,
    delta,
    reps: state?.reps ?? 0,
    easeFactor: state?.easeFactor ?? 2.5,
    intervalDays: state?.intervalDays ?? 0,
    nextReviewAt: state?.nextReviewAt ?? new Date(),
  };
}

/**
 * Applies a tutor articulation-grading outcome to a single concept proficiency state.
 * - STRONG: positive proportional delta (k = 0.05)
 * - SHAKY: negative proportional delta (k = 0.05)
 * - GAP: negative proportional delta (k = 0.10) so a subsequent re-explained quiz
 *   correct (+0.05) does not net above the pre-gap score.
 * Halves `k` when derived from an unapproved question ([[adr-0001]]).
 */
export function applyArticulationOutcome(
  state: ConceptProficiencyState | undefined,
  outcome: ArticulationOutcome,
): ConceptProficiencyState & { delta: number } {
  const currentScore = state?.assessed ? state.score : BASELINE_SCORE;
  const isPositive = outcome.verdict === 'STRONG';
  const k =
    outcome.verdict === 'STRONG'
      ? EVIDENCE_FACTORS.ARTICULATION_STRONG
      : outcome.verdict === 'GAP'
        ? EVIDENCE_FACTORS.ARTICULATION_GAP
        : EVIDENCE_FACTORS.ARTICULATION_SHAKY;

  const { newScore, delta } = calculateProportionalDelta(
    currentScore,
    k,
    isPositive,
    outcome.isApproved ?? true,
  );

  return {
    ...state,
    score: newScore,
    assessed: true,
    delta,
    reps: state?.reps ?? 0,
    easeFactor: state?.easeFactor ?? 2.5,
    intervalDays: state?.intervalDays ?? 0,
    nextReviewAt: state?.nextReviewAt ?? new Date(),
  };
}

/**
 * Applies all strengths and gaps from an interview report to in-scope concept proficiencies.
 *
 * Rules:
 * - Strengths raise proficiency (k = 0.20)
 * - Gaps lower proficiency by severity (high=0.20, medium=0.10, low=0.05)
 * - Multiple occurrences for the same concept are applied sequentially in order (strengths first, then gaps)
 * - Transitions unassessed concepts to assessed: true, applying delta starting from BASELINE_SCORE (50.0)
 * - Pure function, returning an updated map of concept proficiencies
 */
export function applyReportOutcome(
  currentProficiencies: Map<string, ConceptProficiencyState>,
  report: ReportData,
  isApproved = true,
): Map<string, ConceptProficiencyState & { delta: number }> {
  const updated = new Map<
    string,
    ConceptProficiencyState & { delta: number }
  >();

  // Helper to fetch or initialize state for a concept
  function getState(
    conceptId: string,
  ): ConceptProficiencyState & { delta: number } {
    const existingUpdated = updated.get(conceptId);
    if (existingUpdated) {
      return existingUpdated;
    }
    const existing = currentProficiencies.get(conceptId);
    return {
      score: existing?.assessed ? existing.score : BASELINE_SCORE,
      assessed: existing?.assessed ?? false,
      reps: existing?.reps ?? 0,
      easeFactor: existing?.easeFactor ?? 2.5,
      intervalDays: existing?.intervalDays ?? 0,
      nextReviewAt: existing?.nextReviewAt,
      delta: 0,
    };
  }

  // 1. Process strengths first
  for (const strength of report.strengths) {
    const state = getState(strength.conceptId);
    const { newScore, delta } = calculateProportionalDelta(
      state.score,
      EVIDENCE_FACTORS.INTERVIEW_STRENGTH,
      true,
      isApproved,
    );

    updated.set(strength.conceptId, {
      ...state,
      score: newScore,
      assessed: true,
      delta: state.delta + delta,
    });
  }

  // 2. Process gaps second
  for (const gap of report.gaps) {
    const state = getState(gap.conceptId);
    const k = getGapEvidenceFactor(gap.severity);
    const { newScore, delta } = calculateProportionalDelta(
      state.score,
      k,
      false,
      isApproved,
    );

    updated.set(gap.conceptId, {
      ...state,
      score: newScore,
      assessed: true,
      delta: state.delta + delta,
    });
  }

  return updated;
}

/**
 * Calculates topic readiness across all concepts in a topic.
 *
 * - Unassessed concepts are strictly excluded from readiness calculations.
 * - Returns `score: null` when 0 concepts in the topic are assessed (representing unmeasured/unknown).
 * - When at least 1 concept is assessed, returns the unweighted arithmetic mean.
 */
export function calculateTopicReadiness(opts: {
  topicId: string;
  conceptIds: string[];
  proficiencies:
    | Map<string, ConceptProficiencyState>
    | Array<{ conceptId: string; score: number; assessed: boolean }>;
}): TopicReadinessResult {
  const { topicId, conceptIds, proficiencies } = opts;
  const uniqueConceptIds = Array.from(new Set(conceptIds));

  let getProficiency: (
    id: string,
  ) => { score: number; assessed: boolean } | undefined;
  if (proficiencies instanceof Map) {
    getProficiency = (id: string) => proficiencies.get(id);
  } else {
    const profMap = new Map<string, { score: number; assessed: boolean }>();
    for (const p of proficiencies) {
      profMap.set(p.conceptId, p);
    }
    getProficiency = (id: string) => profMap.get(id);
  }

  const assessedConcepts: Array<{ score: number }> = [];

  for (const cid of uniqueConceptIds) {
    const prof = getProficiency(cid);
    if (prof && prof.assessed) {
      assessedConcepts.push(prof);
    }
  }

  if (assessedConcepts.length === 0) {
    return {
      topicId,
      score: null,
      assessedCount: 0,
      totalCount: uniqueConceptIds.length,
    };
  }

  const sum = assessedConcepts.reduce((acc, c) => acc + c.score, 0);
  const score = sum / assessedConcepts.length;

  return {
    topicId,
    score,
    assessedCount: assessedConcepts.length,
    totalCount: uniqueConceptIds.length,
  };
}

/**
 * Maps quiz and interview outcomes to SM-2 quality grades (0-5) per ADR-0002.
 * Pure mapping helper for future Phase 2 scheduler.
 *
 * | Outcome | Quality |
 * |---|---|
 * | Quiz correct, first try | 5 |
 * | Quiz correct after re-explain | 3 |
 * | Quiz wrong | 1 |
 * | Interview gap, low severity | 3 |
 * | Interview gap, medium severity | 2 |
 * | Interview gap, high severity | 1 |
 */
export function mapOutcomeToSm2Quality(outcome: Sm2Outcome): number {
  if (outcome.type === 'quiz') {
    if (outcome.correct) {
      if (outcome.reExplain) {
        return 3;
      }
      return 5;
    }
    return 1;
  }

  // Interview gap
  switch (outcome.severity) {
    case 'low':
      return 3;
    case 'medium':
      return 2;
    case 'high':
      return 1;
  }
}
