import {
  RUBRIC_COMMUNICATION,
  RUBRIC_CORRECTNESS,
  RUBRIC_DEPTH,
  RUBRIC_OVERALL,
  RUBRIC_TRADEOFFS,
} from '../prompt';
import type { RubricAnchorCheckResult } from './types';

export interface RubricSet {
  correctness: string;
  depth: string;
  tradeoffs: string;
  communication: string;
  overall: string;
}

const CLUSTERING_ZONE_SCORES = [4, 5, 6, 7, 8] as const;

function hasIndividualScoreAnchor(rubric: string, score: number): boolean {
  const pattern = new RegExp(`^\\s*-\\s*${score}\\s*:\\s*\\S+`, 'm');
  return pattern.test(rubric);
}

function hasLowerBandAnchor(rubric: string): boolean {
  return (
    /^\s*-\s*(?:1-3|1-2|1)\s*:\s*\S+/m.test(rubric) &&
    (/^\s*-\s*1-3\s*:/m.test(rubric) || /^\s*-\s*3\s*:/m.test(rubric))
  );
}

function hasUpperBandAnchor(rubric: string): boolean {
  return (
    /^\s*-\s*(?:9-10|9)\s*:\s*\S+/m.test(rubric) &&
    (/^\s*-\s*9-10\s*:/m.test(rubric) || /^\s*-\s*10\s*:/m.test(rubric))
  );
}

function hasOverallCalibrationRule(overallRubric: string): boolean {
  return (
    /dimension/i.test(overallRubric) &&
    /(mean|average|lowest)/i.test(overallRubric)
  );
}

/**
 * Validates that every rubric carries concrete, per-score behavioral anchors
 * across the 4-8 clustering zone (rather than coarse buckets like "4-6" or
 * "7-8") and that overall scoring is explicitly calibrated to dimensions.
 */
export function validateRubricAnchors(
  rubrics: RubricSet,
): RubricAnchorCheckResult {
  const issues: string[] = [];

  const entries: Array<[keyof RubricSet, string]> = [
    ['correctness', rubrics.correctness],
    ['depth', rubrics.depth],
    ['tradeoffs', rubrics.tradeoffs],
    ['communication', rubrics.communication],
    ['overall', rubrics.overall],
  ];

  for (const [name, text] of entries) {
    if (!text || text.trim().length === 0) {
      issues.push(`Rubric "${name}" is empty.`);
      continue;
    }

    if (!hasLowerBandAnchor(text)) {
      issues.push(
        `Rubric "${name}" is missing explicit lower-band anchors (1-3).`,
      );
    }

    const missingMidScores = CLUSTERING_ZONE_SCORES.filter(
      (score) => !hasIndividualScoreAnchor(text, score),
    );
    if (missingMidScores.length > 0) {
      issues.push(
        `Rubric "${name}" lacks individual anchors for clustering-zone score(s): ${missingMidScores.join(', ')}.`,
      );
    }

    if (!hasUpperBandAnchor(text)) {
      issues.push(
        `Rubric "${name}" is missing explicit top-band anchors (9-10).`,
      );
    }
  }

  if (!hasOverallCalibrationRule(rubrics.overall)) {
    issues.push(
      'Rubric "overall" is missing an explicit calibration rule tying overall score to dimension scores.',
    );
  }

  return {
    passed: issues.length === 0,
    issues,
  };
}

/**
 * Checks the currently compiled production evaluator rubrics in `prompt.ts`.
 */
export function checkCurrentRubricAnchors(): RubricAnchorCheckResult {
  return validateRubricAnchors({
    correctness: RUBRIC_CORRECTNESS,
    depth: RUBRIC_DEPTH,
    tradeoffs: RUBRIC_TRADEOFFS,
    communication: RUBRIC_COMMUNICATION,
    overall: RUBRIC_OVERALL,
  });
}
