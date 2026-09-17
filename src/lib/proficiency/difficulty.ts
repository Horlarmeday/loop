export interface ConceptProficiencyInput {
  score: number;
  assessed: boolean;
}

export const DEFAULT_DIFFICULTY = 3;

/**
 * Derives system-owned session difficulty (1-5) from concept proficiencies ([[adr-0009]]).
 *
 * Rules:
 * - Unassessed concepts are excluded from the derivation average ([[adr-0002]]).
 * - If zero concepts are assessed, returns default baseline difficulty (3).
 * - Calibrated bands over the arithmetic mean of assessed concepts:
 *   - score < 30: Difficulty 1 (Novice / Fundamental gaps)
 *   - 30 <= score < 50: Difficulty 2 (Developing)
 *   - 50 <= score < 70: Difficulty 3 (Competent / Baseline)
 *   - 70 <= score < 85: Difficulty 4 (Strong / Advanced)
 *   - score >= 85: Difficulty 5 (Mastery / Deep tech lead)
 *
 * Pure function with zero database imports or side effects (Tier-1 testable).
 */
export function deriveDifficulty(
  proficiencies: ConceptProficiencyInput[],
): number {
  const assessed = proficiencies.filter((p) => p.assessed);
  if (assessed.length === 0) {
    return DEFAULT_DIFFICULTY;
  }

  const sum = assessed.reduce((acc, p) => acc + p.score, 0);
  const mean = sum / assessed.length;

  if (Number.isNaN(mean)) {
    return DEFAULT_DIFFICULTY;
  }

  if (mean < 30) return 1;
  if (mean < 50) return 2;
  if (mean < 70) return 3;
  if (mean < 85) return 4;
  return 5;
}

/**
 * Derives practice session difficulty from system difficulty ([[adr-0009]]).
 *
 * Rules:
 * - Practice mode runs strictly below system difficulty to allow lower-stakes drill.
 * - Steps down by 1 level: Math.max(1, systemDifficulty - 1).
 * - Clamped at floor 1 when system difficulty is 1.
 */
export function derivePracticeDifficulty(systemDifficulty: number): number {
  return Math.max(1, Math.floor(systemDifficulty) - 1);
}
