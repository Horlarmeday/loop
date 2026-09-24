import { describe, expect, it } from 'vitest';
import { calculateTopicVerdict } from './engine';
import type {
  ConceptProficiencyInput,
  MeasuredSessionSummary,
  RealInterviewOutcome,
} from './types';

const MOCK_CONCEPTS_SYSTEM_DESIGN: ConceptProficiencyInput[] = [
  { conceptId: 'c1', title: 'Horizontal Scaling', score: 85, assessed: true },
  { conceptId: 'c2', title: 'Load Balancing', score: 80, assessed: true },
  { conceptId: 'c3', title: 'Database Sharding', score: 78, assessed: true },
  { conceptId: 'c4', title: 'Consistent Hashing', score: 75, assessed: true },
  { conceptId: 'c5', title: 'Caching Strategies', score: 82, assessed: true },
  { conceptId: 'c6', title: 'Message Queues', score: 76, assessed: true },
  {
    conceptId: 'c7',
    title: 'Distributed Transactions',
    score: 74,
    assessed: true,
  },
  { conceptId: 'c8', title: 'Consensus & Raft', score: 72, assessed: true },
  { conceptId: 'c9', title: 'Rate Limiting', score: 50, assessed: false },
  { conceptId: 'c10', title: 'Disaster Recovery', score: 50, assessed: false },
];

const MOCK_SESSIONS_STRONG: MeasuredSessionSummary[] = [
  {
    id: 's-1',
    startedAt: new Date('2026-09-01T10:00:00Z'),
    score: 7.5,
    dimensions: {
      correctness: 8,
      depth: 7,
      tradeoffs: 7,
      communication: 8,
    },
  },
  {
    id: 's-2',
    startedAt: new Date('2026-09-03T10:00:00Z'),
    score: 8.0,
    dimensions: {
      correctness: 8,
      depth: 8,
      tradeoffs: 8,
      communication: 8,
    },
  },
];

describe('calculateTopicVerdict (Pure Engine)', () => {
  it('returns PASS when all 5 senior criteria are met against named bar', () => {
    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: MOCK_CONCEPTS_SYSTEM_DESIGN, // 8/10 assessed = 80% coverage, all >= 72.0, mean = 77.75
      measuredSessions: MOCK_SESSIONS_STRONG, // 2 sessions, avg = 7.75, +0.5 trend
    });

    expect(verdict.status).toBe('PASS');
    expect(verdict.blockingReason).toBeNull();
    expect(verdict.namedBar.title).toBe(
      'Senior system design loop at a big tech company',
    );
    expect(verdict.calibration.status).toBe('uncalibrated');
    expect(verdict.calibration.sampleSize).toBe(0);
    expect(verdict.calibration.label).toBe(
      'Uncalibrated · based on 0 real outcomes',
    );
    expect(verdict.evidence.coveragePercent).toBe(80);
    expect(verdict.evidence.measuredSessionCount).toBe(2);
    expect(verdict.evidence.isRegression).toBe(false);
  });

  it('returns NOT_READY when 0 concepts are assessed', () => {
    const unassessed = MOCK_CONCEPTS_SYSTEM_DESIGN.map((c) => ({
      ...c,
      assessed: false,
    }));
    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: unassessed,
      measuredSessions: [],
    });

    expect(verdict.status).toBe('NOT_READY');
    expect(verdict.blockingReason).toBe(
      'Zero concepts have been assessed in System design.',
    );
    expect(verdict.evidence.assessedCount).toBe(0);
    expect(verdict.evidence.topicScore).toBeNull();
  });

  it('returns NOT_READY when concept coverage is below 70%', () => {
    // Only 4 of 10 assessed = 40%
    const lowCoverage = MOCK_CONCEPTS_SYSTEM_DESIGN.map((c, i) => ({
      ...c,
      assessed: i < 4,
      score: 85,
    }));

    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: lowCoverage,
      measuredSessions: MOCK_SESSIONS_STRONG,
    });

    expect(verdict.status).toBe('NOT_READY');
    expect(verdict.blockingReason).toBe(
      'Insufficient topic coverage: 6 of 10 concepts remain unassessed in an interview.',
    );
    expect(verdict.evidence.coveragePercent).toBe(40);
  });

  it('returns NOT_READY with named failing concepts when concepts are in the review queue (< 70.0)', () => {
    const withGaps: ConceptProficiencyInput[] = [
      ...MOCK_CONCEPTS_SYSTEM_DESIGN.slice(0, 6),
      {
        conceptId: 'c7',
        title: 'Distributed Transactions',
        score: 62.4,
        assessed: true,
      },
      {
        conceptId: 'c8',
        title: 'Consensus & Raft',
        score: 55.0,
        assessed: true,
      },
      ...MOCK_CONCEPTS_SYSTEM_DESIGN.slice(8),
    ];

    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: withGaps,
      measuredSessions: MOCK_SESSIONS_STRONG,
    });

    expect(verdict.status).toBe('NOT_READY');
    expect(verdict.blockingReason).toBe(
      '2 concepts below senior standard: Consensus & Raft (55.0) and Distributed Transactions (62.4).',
    );
    expect(verdict.evidence.failingConcepts).toHaveLength(2);
    expect(verdict.evidence.failingConcepts[0].title).toBe('Consensus & Raft');
  });

  it('enforces small-sample bias by rejecting PASS with < 2 measured sessions', () => {
    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: MOCK_CONCEPTS_SYSTEM_DESIGN,
      measuredSessions: [MOCK_SESSIONS_STRONG[0]], // Only 1 measured session
    });

    expect(verdict.status).toBe('NOT_READY');
    expect(verdict.blockingReason).toBe(
      'Insufficient full interview evidence: 1 of 2 required measured sessions completed.',
    );
    expect(verdict.evidence.measuredSessionCount).toBe(1);
  });

  it('returns NOT_READY when session dimension performance is below 7.0', () => {
    const sessionsWithWeakDimension: MeasuredSessionSummary[] = [
      {
        id: 's-1',
        startedAt: new Date('2026-09-01T10:00:00Z'),
        score: 6.8,
        dimensions: {
          correctness: 8,
          depth: 7,
          tradeoffs: 5.0,
          communication: 7,
        },
      },
      {
        id: 's-2',
        startedAt: new Date('2026-09-03T10:00:00Z'),
        score: 6.8,
        dimensions: {
          correctness: 8,
          depth: 8,
          tradeoffs: 5.4,
          communication: 6,
        },
      },
    ];

    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: MOCK_CONCEPTS_SYSTEM_DESIGN,
      measuredSessions: sessionsWithWeakDimension,
    });

    expect(verdict.status).toBe('NOT_READY');
    expect(verdict.blockingReason).toBe(
      'Tradeoffs dimension consistently below senior bar (5.2 / 10 across 2 measured sessions).',
    );
    expect(verdict.evidence.lowestDimension?.name).toBe('tradeoffs');
    expect(verdict.evidence.lowestDimension?.averageScore).toBe(5.2);
  });

  it('returns NOT_READY when active score regression is detected (> 0.4 drop)', () => {
    const regressingSessions: MeasuredSessionSummary[] = [
      {
        id: 's-1',
        startedAt: new Date('2026-09-01T10:00:00Z'),
        score: 8.0,
        dimensions: {
          correctness: 8,
          depth: 8,
          tradeoffs: 8,
          communication: 8,
        },
      },
      {
        id: 's-2',
        startedAt: new Date('2026-09-03T10:00:00Z'),
        score: 7.2,
        dimensions: {
          correctness: 7,
          depth: 7,
          tradeoffs: 7,
          communication: 8,
        },
      },
    ];

    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: MOCK_CONCEPTS_SYSTEM_DESIGN,
      measuredSessions: regressingSessions, // 8.0 -> 7.2 = -0.8 drop
    });

    expect(verdict.status).toBe('NOT_READY');
    expect(verdict.evidence.isRegression).toBe(true);
    expect(verdict.evidence.recentScoreDelta).toBe(-0.8);
    expect(verdict.blockingReason).toBe(
      'Recent score regression detected: performance declined by 0.8 points across measured sessions.',
    );
  });

  it('reports calibrated status and accuracy when real outcomes reach 5', () => {
    const outcomes: RealInterviewOutcome[] = [
      {
        id: 'o-1',
        userId: 'u-1',
        topicId: 'system-design',
        date: new Date('2026-09-01'),
        passed: true,
        standingVerdict: 'PASS',
      },
      {
        id: 'o-2',
        userId: 'u-1',
        topicId: 'system-design',
        date: new Date('2026-09-02'),
        passed: false,
        standingVerdict: 'NOT_READY',
      },
      {
        id: 'o-3',
        userId: 'u-1',
        topicId: 'system-design',
        date: new Date('2026-09-03'),
        passed: true,
        standingVerdict: 'PASS',
      },
      {
        id: 'o-4',
        userId: 'u-1',
        topicId: 'system-design',
        date: new Date('2026-09-04'),
        passed: true,
        standingVerdict: 'NOT_READY', // 1 mismatch
      },
      {
        id: 'o-5',
        userId: 'u-1',
        topicId: 'system-design',
        date: new Date('2026-09-05'),
        passed: true,
        standingVerdict: 'PASS',
      },
    ];

    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: MOCK_CONCEPTS_SYSTEM_DESIGN,
      measuredSessions: MOCK_SESSIONS_STRONG,
      outcomes,
    });

    expect(verdict.calibration.status).toBe('calibrated');
    expect(verdict.calibration.sampleSize).toBe(5);
    expect(verdict.calibration.label).toBe(
      'Calibrated · based on 5 real outcomes',
    );
    expect(verdict.calibration.accuracyPercent).toBe(80); // 4 out of 5 matches = 80%
  });

  it('returns NOT_READY when an individual dimension is below 7.0 even if session average is >= 7.0', () => {
    // correctness: 8.5, depth: 8.5, communication: 8.5, tradeoffs: 4.5 -> avg = 7.5
    const sessionsWithWeakDimensionHighAvg: MeasuredSessionSummary[] = [
      {
        id: 's-1',
        startedAt: new Date('2026-09-01T10:00:00Z'),
        score: 7.5,
        dimensions: {
          correctness: 8.5,
          depth: 8.5,
          tradeoffs: 4.5,
          communication: 8.5,
        },
      },
      {
        id: 's-2',
        startedAt: new Date('2026-09-03T10:00:00Z'),
        score: 7.5,
        dimensions: {
          correctness: 8.5,
          depth: 8.5,
          tradeoffs: 4.5,
          communication: 8.5,
        },
      },
    ];

    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: MOCK_CONCEPTS_SYSTEM_DESIGN,
      measuredSessions: sessionsWithWeakDimensionHighAvg,
    });

    expect(verdict.status).toBe('NOT_READY');
    expect(verdict.blockingReason).toBe(
      'Tradeoffs dimension consistently below senior bar (4.5 / 10 across 2 measured sessions).',
    );
  });

  it('filters outcomes strictly by topicId when calculating sample size and accuracy', () => {
    const mixedOutcomes: RealInterviewOutcome[] = [
      {
        id: 'o-1',
        userId: 'u-1',
        topicId: 'system-design',
        date: new Date('2026-09-01'),
        passed: true,
        standingVerdict: 'PASS',
      },
      {
        id: 'o-2',
        userId: 'u-1',
        topicId: 'other-topic',
        date: new Date('2026-09-02'),
        passed: true,
        standingVerdict: 'PASS',
      },
    ];

    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: MOCK_CONCEPTS_SYSTEM_DESIGN,
      measuredSessions: MOCK_SESSIONS_STRONG,
      outcomes: mixedOutcomes,
    });

    expect(verdict.calibration.sampleSize).toBe(1);
    expect(verdict.calibration.label).toBe(
      'Uncalibrated · based on 1 real outcome',
    );
  });

  it('does not treat concept with rounded score 70.0 as failing', () => {
    const conceptsWithBorderline: ConceptProficiencyInput[] = [
      ...MOCK_CONCEPTS_SYSTEM_DESIGN.slice(0, 7),
      {
        conceptId: 'c8',
        title: 'Consensus & Raft',
        score: 69.96, // rounds to 70.0
        assessed: true,
      },
      ...MOCK_CONCEPTS_SYSTEM_DESIGN.slice(8),
    ];

    const verdict = calculateTopicVerdict({
      topicId: 'system-design',
      concepts: conceptsWithBorderline,
      measuredSessions: MOCK_SESSIONS_STRONG,
    });

    expect(verdict.status).toBe('PASS');
    expect(verdict.evidence.failingConcepts).toHaveLength(0);
  });
});
