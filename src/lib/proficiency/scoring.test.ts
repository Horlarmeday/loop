import { describe, expect, it } from 'vitest';
import {
  applyArticulationOutcome,
  applyQuizOutcome,
  applyReportOutcome,
  calculateProportionalDelta,
  calculateTopicReadiness,
  getGapEvidenceFactor,
  mapOutcomeToSm2Quality,
} from './scoring';
import {
  BASELINE_SCORE,
  EVIDENCE_FACTORS,
  type ConceptProficiencyState,
} from './types';
import type { ReportData } from '@/lib/evaluator/types';

describe('scoring arithmetic: calculateProportionalDelta', () => {
  it('calculates proportional positive delta at mid-range (50 -> 60) per ADR-0002', () => {
    const { newScore, delta } = calculateProportionalDelta(
      50,
      EVIDENCE_FACTORS.INTERVIEW_STRENGTH,
      true,
      true,
    );
    expect(delta).toBe(10);
    expect(newScore).toBe(60);
  });

  it('calculates proportional positive delta at higher range (85 -> 88) per ADR-0002', () => {
    const { newScore, delta } = calculateProportionalDelta(
      85,
      EVIDENCE_FACTORS.INTERVIEW_STRENGTH,
      true,
      true,
    );
    expect(delta).toBeCloseTo(3, 5);
    expect(newScore).toBeCloseTo(88, 5);
  });

  it('demonstrates asymptotic damping: gain at 50 is more than 3x the gain at 85', () => {
    const deltaAt50 = calculateProportionalDelta(
      50,
      EVIDENCE_FACTORS.INTERVIEW_STRENGTH,
      true,
    ).delta;
    const deltaAt85 = calculateProportionalDelta(
      85,
      EVIDENCE_FACTORS.INTERVIEW_STRENGTH,
      true,
    ).delta;

    expect(deltaAt50).toBe(10);
    expect(deltaAt85).toBeCloseTo(3, 5);
    expect(deltaAt50).toBeGreaterThan(deltaAt85 * 3);
  });

  it('handles boundary at 0 correctly', () => {
    const positiveAtZero = calculateProportionalDelta(0, 0.2, true);
    expect(positiveAtZero.delta).toBe(20);
    expect(positiveAtZero.newScore).toBe(20);

    const negativeAtZero = calculateProportionalDelta(0, 0.2, false);
    expect(negativeAtZero.delta).toBe(-0);
    expect(negativeAtZero.newScore).toBe(0);
  });

  it('handles boundary at 100 correctly', () => {
    const positiveAtHundred = calculateProportionalDelta(100, 0.2, true);
    expect(positiveAtHundred.delta).toBe(0);
    expect(positiveAtHundred.newScore).toBe(100);

    const negativeAtHundred = calculateProportionalDelta(100, 0.2, false);
    expect(negativeAtHundred.delta).toBe(-20);
    expect(negativeAtHundred.newScore).toBe(80);
  });

  it('asymptotically never exceeds 100 or drops below 0 near boundaries', () => {
    const nearHundred = calculateProportionalDelta(99, 0.2, true);
    expect(nearHundred.newScore).toBeCloseTo(99.2, 5);
    expect(nearHundred.newScore).toBeLessThan(100);

    const nearZero = calculateProportionalDelta(1, 0.2, false);
    expect(nearZero.newScore).toBeCloseTo(0.8, 5);
    expect(nearZero.newScore).toBeGreaterThan(0);
  });

  it('applies half-weight rule for unapproved questions per ADR-0001', () => {
    const approved = calculateProportionalDelta(50, 0.2, true, true);
    const unapproved = calculateProportionalDelta(50, 0.2, true, false);

    expect(approved.delta).toBe(10);
    expect(unapproved.delta).toBe(5);
    expect(unapproved.newScore).toBe(55);

    const approvedNegative = calculateProportionalDelta(50, 0.2, false, true);
    const unapprovedNegative = calculateProportionalDelta(
      50,
      0.2,
      false,
      false,
    );

    expect(approvedNegative.delta).toBe(-10);
    expect(unapprovedNegative.delta).toBe(-5);
    expect(unapprovedNegative.newScore).toBe(45);
  });
});

describe('interview gap severity scaling', () => {
  it('scales penalty strictly by severity: high > medium > low', () => {
    const highK = getGapEvidenceFactor('high');
    const medK = getGapEvidenceFactor('medium');
    const lowK = getGapEvidenceFactor('low');

    expect(highK).toBe(0.2);
    expect(medK).toBe(0.1);
    expect(lowK).toBe(0.05);

    const highPenalty = Math.abs(
      calculateProportionalDelta(50, highK, false).delta,
    );
    const medPenalty = Math.abs(
      calculateProportionalDelta(50, medK, false).delta,
    );
    const lowPenalty = Math.abs(
      calculateProportionalDelta(50, lowK, false).delta,
    );

    expect(highPenalty).toBe(10);
    expect(medPenalty).toBe(5);
    expect(lowPenalty).toBe(2.5);

    expect(highPenalty).toBeGreaterThan(medPenalty);
    expect(medPenalty).toBeGreaterThan(lowPenalty);
  });
});

describe('applyQuizOutcome', () => {
  it('activates unassessed concept starting from baseline 50', () => {
    const result = applyQuizOutcome(undefined, { correct: true });
    expect(result.assessed).toBe(true);
    expect(result.score).toBe(52.5); // 50 + (100 - 50) * 0.05
    expect(result.delta).toBe(2.5);
  });

  it('applies wrong quiz outcome on existing assessed state', () => {
    const state: ConceptProficiencyState = { score: 70, assessed: true };
    const result = applyQuizOutcome(state, { correct: false });

    expect(result.assessed).toBe(true);
    // 70 - 70 * 0.05 = 70 - 3.5 = 66.5
    expect(result.score).toBe(66.5);
    expect(result.delta).toBe(-3.5);
  });

  it('halves delta for unapproved quiz question', () => {
    const result = applyQuizOutcome(undefined, {
      correct: true,
      isApproved: false,
    });
    // k = 0.05 / 2 = 0.025; 50 + 50 * 0.025 = 51.25
    expect(result.score).toBe(51.25);
    expect(result.delta).toBe(1.25);
  });

  it('strictly baselines to 50 when existing state has assessed: false regardless of state.score', () => {
    const unassessedState: ConceptProficiencyState = {
      score: 80,
      assessed: false,
    };
    const result = applyQuizOutcome(unassessedState, { correct: true });

    expect(result.assessed).toBe(true);
    // Baseline is 50, not 80: 50 + (100 - 50) * 0.05 = 52.5
    expect(result.score).toBe(52.5);
    expect(result.delta).toBe(2.5);
  });
});

describe('applyReportOutcome', () => {
  const dummyReport: ReportData = {
    overall: 8,
    dimensions: { correctness: 8, depth: 8, tradeoffs: 7, communication: 8 },
    strengths: [
      {
        conceptId: 'cache-invalidation',
        note: 'Strong explanation of write-through',
      },
      { conceptId: 'scaling-reads', note: 'Good replication lag tradeoffs' },
    ],
    gaps: [
      {
        conceptId: 'db-indexing',
        severity: 'medium',
        note: 'Missed write amplification',
      },
      {
        conceptId: 'cache-stampede',
        severity: 'high',
        note: 'No mutex or probabilistic early expiration',
      },
    ],
    modelAnswer: 'Model answer text',
  };

  it('updates proficiencies bidirectionally: raises strengths and lowers gaps', () => {
    const currentProficiencies = new Map<string, ConceptProficiencyState>([
      ['cache-invalidation', { score: 50, assessed: true }],
      ['db-indexing', { score: 60, assessed: true }],
    ]);

    const updated = applyReportOutcome(currentProficiencies, dummyReport);

    // cache-invalidation: strength -> 50 + 50 * 0.20 = 60
    const cacheProf = updated.get('cache-invalidation')!;
    expect(cacheProf.assessed).toBe(true);
    expect(cacheProf.score).toBe(60);
    expect(cacheProf.delta).toBe(10);

    // db-indexing: medium gap -> 60 - 60 * 0.10 = 54
    const dbProf = updated.get('db-indexing')!;
    expect(dbProf.assessed).toBe(true);
    expect(dbProf.score).toBe(54);
    expect(dbProf.delta).toBe(-6);

    // scaling-reads: previously unassessed -> activates from baseline 50 -> 60
    const readProf = updated.get('scaling-reads')!;
    expect(readProf.assessed).toBe(true);
    expect(readProf.score).toBe(60);
    expect(readProf.delta).toBe(10);

    // cache-stampede: previously unassessed -> activates from baseline 50 -> 50 - 50 * 0.20 = 40
    const stampedeProf = updated.get('cache-stampede')!;
    expect(stampedeProf.assessed).toBe(true);
    expect(stampedeProf.score).toBe(40);
    expect(stampedeProf.delta).toBe(-10);
  });

  it('processes multiple occurrences for the same concept sequentially (strengths then gaps)', () => {
    const multiReport: ReportData = {
      overall: 7,
      dimensions: { correctness: 7, depth: 7, tradeoffs: 7, communication: 7 },
      strengths: [
        { conceptId: 'caching-basics', note: 'Good hit ratio reasoning' },
      ],
      gaps: [
        {
          conceptId: 'caching-basics',
          severity: 'medium',
          note: 'Did not consider eviction policies',
        },
      ],
      modelAnswer: 'Sample answer',
    };

    const currentProficiencies = new Map<string, ConceptProficiencyState>([
      ['caching-basics', { score: 50, assessed: true }],
    ]);

    const updated = applyReportOutcome(currentProficiencies, multiReport);
    const prof = updated.get('caching-basics')!;

    // Step 1: Strength raises 50 -> 60 (delta +10)
    // Step 2: Medium gap on 60 -> 60 - 60 * 0.10 = 54 (delta -6)
    // Net delta = +4, final score = 54
    expect(prof.score).toBe(54);
    expect(prof.delta).toBe(4);
  });

  it('applies half-weight to report when isApproved is false', () => {
    const report: ReportData = {
      overall: 8,
      dimensions: { correctness: 8, depth: 8, tradeoffs: 8, communication: 8 },
      strengths: [{ conceptId: 'caching', note: 'Good' }],
      gaps: [{ conceptId: 'indexing', severity: 'high', note: 'Bad' }],
      modelAnswer: 'Ans',
    };

    const updated = applyReportOutcome(new Map(), report, false);

    // strength from 50: k = 0.2 / 2 = 0.1 -> 50 + 50 * 0.1 = 55
    expect(updated.get('caching')!.score).toBe(55);
    expect(updated.get('caching')!.delta).toBe(5);

    // high gap from 50: k = 0.2 / 2 = 0.1 -> 50 - 50 * 0.1 = 45
    expect(updated.get('indexing')!.score).toBe(45);
    expect(updated.get('indexing')!.delta).toBe(-5);
  });

  it('strictly baselines to 50 for unassessed concept even if existing record has non-50 score', () => {
    const currentProficiencies = new Map<string, ConceptProficiencyState>([
      ['cache-invalidation', { score: 80, assessed: false }],
    ]);

    const report: ReportData = {
      overall: 8,
      dimensions: { correctness: 8, depth: 8, tradeoffs: 8, communication: 8 },
      strengths: [{ conceptId: 'cache-invalidation', note: 'Good' }],
      gaps: [],
      modelAnswer: 'Ans',
    };

    const updated = applyReportOutcome(currentProficiencies, report);
    const prof = updated.get('cache-invalidation')!;

    expect(prof.assessed).toBe(true);
    // Baseline is 50, not 80: 50 + (100 - 50) * 0.20 = 60
    expect(prof.score).toBe(60);
    expect(prof.delta).toBe(10);
  });
});

describe('calculateTopicReadiness', () => {
  const conceptIds = ['c1', 'c2', 'c3', 'c4'];

  it('returns null when 0 concepts are assessed (unmeasured/unknown)', () => {
    const proficiencies = new Map<string, ConceptProficiencyState>([
      ['c1', { score: BASELINE_SCORE, assessed: false }],
      ['c2', { score: BASELINE_SCORE, assessed: false }],
    ]);

    const readiness = calculateTopicReadiness({
      topicId: 'system-design',
      conceptIds,
      proficiencies,
    });

    expect(readiness.score).toBeNull();
    expect(readiness.assessedCount).toBe(0);
    expect(readiness.totalCount).toBe(4);
  });

  it('excludes unassessed concepts from the readiness average', () => {
    const proficiencies = new Map<string, ConceptProficiencyState>([
      ['c1', { score: 80, assessed: true }],
      ['c2', { score: 60, assessed: true }],
      ['c3', { score: 50, assessed: false }], // unassessed, must be excluded
      ['c4', { score: 50, assessed: false }], // unassessed, must be excluded
    ]);

    const readiness = calculateTopicReadiness({
      topicId: 'system-design',
      conceptIds,
      proficiencies,
    });

    // Average of c1 (80) and c2 (60) = 70. c3 and c4 are ignored.
    expect(readiness.score).toBe(70);
    expect(readiness.assessedCount).toBe(2);
    expect(readiness.totalCount).toBe(4);
  });

  it('works when proficiencies is passed as an array of rows', () => {
    const rows = [
      { conceptId: 'c1', score: 90, assessed: true },
      { conceptId: 'c2', score: 70, assessed: true },
    ];

    const readiness = calculateTopicReadiness({
      topicId: 'system-design',
      conceptIds,
      proficiencies: rows,
    });

    expect(readiness.score).toBe(80);
    expect(readiness.assessedCount).toBe(2);
    expect(readiness.totalCount).toBe(4);
  });

  it('deduplicates conceptIds so duplicate inputs do not distort counts or skew score weights', () => {
    const proficiencies = new Map<string, ConceptProficiencyState>([
      ['c1', { score: 90, assessed: true }],
      ['c2', { score: 70, assessed: true }],
    ]);

    const duplicateConceptIds = ['c1', 'c1', 'c1', 'c2'];

    const readiness = calculateTopicReadiness({
      topicId: 'system-design',
      conceptIds: duplicateConceptIds,
      proficiencies,
    });

    expect(readiness.totalCount).toBe(2);
    expect(readiness.assessedCount).toBe(2);
    // Unweighted average of 90 and 70 is 80, not skewed to (90*3 + 70)/4 = 85
    expect(readiness.score).toBe(80);
  });
});

describe('mapOutcomeToSm2Quality per ADR-0002 table', () => {
  it('maps quiz outcomes correctly', () => {
    expect(
      mapOutcomeToSm2Quality({ type: 'quiz', correct: true, firstTry: true }),
    ).toBe(5);
    expect(
      mapOutcomeToSm2Quality({ type: 'quiz', correct: true, reExplain: true }),
    ).toBe(3);
    expect(mapOutcomeToSm2Quality({ type: 'quiz', correct: false })).toBe(1);
  });

  it('maps interview gap severities correctly', () => {
    expect(mapOutcomeToSm2Quality({ type: 'gap', severity: 'low' })).toBe(3);
    expect(mapOutcomeToSm2Quality({ type: 'gap', severity: 'medium' })).toBe(2);
    expect(mapOutcomeToSm2Quality({ type: 'gap', severity: 'high' })).toBe(1);
  });
});

describe('applyArticulationOutcome', () => {
  it('raises score proportionally on STRONG articulation', () => {
    const result = applyArticulationOutcome(
      { score: 60, assessed: true },
      { verdict: 'STRONG' },
    );
    // 60 + (100 - 60) * 0.05 = 62
    expect(result.assessed).toBe(true);
    expect(result.score).toBe(62);
    expect(result.delta).toBe(2);
  });

  it('lowers score proportionally on SHAKY articulation', () => {
    const result = applyArticulationOutcome(
      { score: 60, assessed: true },
      { verdict: 'SHAKY' },
    );
    // 60 - 60 * 0.05 = 57
    expect(result.assessed).toBe(true);
    expect(result.score).toBe(57);
    expect(result.delta).toBe(-3);
  });

  it('applies larger negative delta on GAP articulation so subsequent quiz recovery does not net higher', () => {
    const initial: ConceptProficiencyState = { score: 60, assessed: true };
    const afterGap = applyArticulationOutcome(initial, { verdict: 'GAP' });
    // 60 - 60 * 0.10 = 54
    expect(afterGap.score).toBe(54);
    expect(afterGap.delta).toBe(-6);

    const afterQuizRecovery = applyQuizOutcome(afterGap, {
      correct: true,
      reExplain: true,
    });
    // 54 + (100 - 54) * 0.05 = 56.3 <= 60 (never inflates past pre-gap score)
    expect(afterQuizRecovery.score).toBeCloseTo(56.3, 5);
    expect(afterQuizRecovery.score).toBeLessThanOrEqual(initial.score);
  });

  it('halves articulation delta when question is unapproved', () => {
    const result = applyArticulationOutcome(
      { score: 60, assessed: true },
      { verdict: 'STRONG', isApproved: false },
    );
    // 60 + (100 - 60) * 0.025 = 61
    expect(result.score).toBe(61);
    expect(result.delta).toBe(1);
  });

  it('baselines unassessed concepts to 50 regardless of stored score', () => {
    const result = applyArticulationOutcome(
      { score: 85, assessed: false },
      { verdict: 'STRONG' },
    );
    expect(result.assessed).toBe(true);
    expect(result.score).toBe(52.5);
  });
});
