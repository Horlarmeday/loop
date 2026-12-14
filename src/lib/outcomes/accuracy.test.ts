import { describe, expect, it } from 'vitest';
import {
  calculatePredictionAccuracy,
  classifyOutcomeMatch,
  classifySampleState,
  projectTopicOutcomes,
} from './accuracy';
import type { RealInterviewOutcomeRecord } from './types';

function makeRecord(
  overrides: Partial<RealInterviewOutcomeRecord> = {},
): RealInterviewOutcomeRecord {
  return {
    id: 'out-1',
    userId: 'user-1',
    topicIds: ['system-design'],
    date: new Date('2026-09-10T00:00:00.000Z'),
    passed: true,
    standingVerdict: 'PASS',
    topicVerdicts: {
      'system-design': {
        status: 'PASS',
        blockingReason: null,
        namedBarTitle: 'Senior system design loop at a big tech company',
        evaluatedAt: '2026-09-10T00:00:00.000Z',
      },
    },
    notes: null,
    createdAt: new Date('2026-09-10T12:00:00.000Z'),
    updatedAt: new Date('2026-09-10T12:00:00.000Z'),
    ...overrides,
  };
}

describe('calculatePredictionAccuracy (Pure Engine)', () => {
  it('handles empty state (n = 0)', () => {
    const summary = calculatePredictionAccuracy([]);

    expect(summary.sampleSize).toBe(0);
    expect(summary.sampleState).toBe('empty');
    expect(summary.hitRatePercent).toBeNull();
    expect(summary.matches).toBe(0);
    expect(summary.falsePasses).toBe(0);
    expect(summary.falseNotReadies).toBe(0);
    expect(summary.timeline).toEqual([]);
    expect(summary.byTopic).toEqual([]);
  });

  it('never computes a hit rate percentage when sampleSize === 1', () => {
    const summary = calculatePredictionAccuracy([
      makeRecord({
        id: 'out-1',
        standingVerdict: 'PASS',
        passed: true,
      }),
    ]);

    expect(summary.sampleSize).toBe(1);
    expect(summary.sampleState).toBe('single');
    expect(summary.matches).toBe(1);
    expect(summary.hitRatePercent).toBeNull();
    expect(summary.timeline[0].cumulativeAccuracyPercent).toBeNull();
    expect(summary.byTopic[0].hitRatePercent).toBeNull();
  });

  it('computes cumulative timeline, asymmetric errors, and topic breakdowns across multiple outcomes', () => {
    const records: RealInterviewOutcomeRecord[] = [
      // Out of chronological order intentionally to verify sorting
      makeRecord({
        id: 'out-3',
        date: new Date('2026-09-20T00:00:00.000Z'),
        topicIds: ['system-design', 'postgres'],
        standingVerdict: 'NOT_READY',
        passed: true, // false_not_ready at interview level
        topicVerdicts: {
          'system-design': {
            status: 'PASS',
            blockingReason: null,
            namedBarTitle: 'Senior system design',
            evaluatedAt: '2026-09-20T00:00:00.000Z',
          },
          postgres: {
            status: 'NOT_READY',
            blockingReason: 'Query plan gap',
            namedBarTitle: 'Senior postgres',
            evaluatedAt: '2026-09-20T00:00:00.000Z',
          },
        },
      }),
      makeRecord({
        id: 'out-1',
        date: new Date('2026-09-05T00:00:00.000Z'),
        topicIds: ['system-design'],
        standingVerdict: 'PASS',
        passed: false, // false_pass
      }),
      makeRecord({
        id: 'out-2',
        date: new Date('2026-09-12T00:00:00.000Z'),
        topicIds: ['postgres'],
        standingVerdict: 'NOT_READY',
        passed: false, // match
        topicVerdicts: {
          postgres: {
            status: 'NOT_READY',
            blockingReason: 'Coverage low',
            namedBarTitle: 'Senior postgres',
            evaluatedAt: '2026-09-12T00:00:00.000Z',
          },
        },
      }),
    ];

    const summary = calculatePredictionAccuracy(records);

    expect(summary.sampleSize).toBe(3);
    expect(summary.sampleState).toBe('small_sample');
    expect(summary.matches).toBe(1);
    expect(summary.mismatches).toBe(2);
    expect(summary.falsePasses).toBe(1);
    expect(summary.falseNotReadies).toBe(1);
    expect(summary.hitRatePercent).toBe(33);

    expect(summary.timeline.map((p) => p.outcomeId)).toEqual([
      'out-1',
      'out-2',
      'out-3',
    ]);
    expect(summary.timeline[0].cumulativeAccuracyPercent).toBeNull();
    expect(summary.timeline[1].cumulativeAccuracyPercent).toBe(50);
    expect(summary.timeline[2].cumulativeAccuracyPercent).toBe(33);

    const sdTopic = summary.byTopic.find((t) => t.topicId === 'system-design');
    expect(sdTopic).toEqual({
      topicId: 'system-design',
      topicTitle: 'System design',
      sampleSize: 2,
      matches: 1,
      falsePasses: 1,
      falseNotReadies: 0,
      hitRatePercent: 50,
    });

    const pgTopic = summary.byTopic.find((t) => t.topicId === 'postgres');
    expect(pgTopic).toEqual({
      topicId: 'postgres',
      topicTitle: 'Postgres',
      sampleSize: 2,
      matches: 1,
      falsePasses: 0,
      falseNotReadies: 1,
      hitRatePercent: 50,
    });
  });

  it('transitions sampleState to calibrated at 5 outcomes', () => {
    const records = Array.from({ length: 5 }, (_, i) =>
      makeRecord({
        id: `out-${i + 1}`,
        date: new Date(`2026-09-0${i + 1}T00:00:00.000Z`),
        standingVerdict: 'PASS',
        passed: i < 4,
      }),
    );

    const summary = calculatePredictionAccuracy(records);
    expect(summary.sampleState).toBe('calibrated');
    expect(summary.hitRatePercent).toBe(80);
    expect(summary.falsePasses).toBe(1);
  });

  it('projects multi-topic records per topic using stored topicVerdicts snapshot', () => {
    const record = makeRecord({
      id: 'out-multi',
      topicIds: ['system-design', 'postgres'],
      standingVerdict: 'NOT_READY',
      passed: true,
      topicVerdicts: {
        'system-design': {
          status: 'PASS',
          blockingReason: null,
          namedBarTitle: 'Senior system design',
          evaluatedAt: '2026-09-20T00:00:00.000Z',
        },
        postgres: {
          status: 'NOT_READY',
          blockingReason: 'Gap',
          namedBarTitle: 'Senior postgres',
          evaluatedAt: '2026-09-20T00:00:00.000Z',
        },
      },
    });

    const sdProjected = projectTopicOutcomes([record], 'system-design');
    const pgProjected = projectTopicOutcomes([record], 'postgres');
    const nodeProjected = projectTopicOutcomes([record], 'nodejs');

    expect(sdProjected).toHaveLength(1);
    expect(sdProjected[0].standingVerdict).toBe('PASS');
    expect(pgProjected).toHaveLength(1);
    expect(pgProjected[0].standingVerdict).toBe('NOT_READY');
    expect(nodeProjected).toEqual([]);
  });

  it('classifies outcome matches and sample states directly', () => {
    expect(classifyOutcomeMatch('PASS', true)).toEqual({
      matched: true,
      errorKind: 'match',
    });
    expect(classifyOutcomeMatch('NOT_READY', false)).toEqual({
      matched: true,
      errorKind: 'match',
    });
    expect(classifyOutcomeMatch('PASS', false)).toEqual({
      matched: false,
      errorKind: 'false_pass',
    });
    expect(classifyOutcomeMatch('NOT_READY', true)).toEqual({
      matched: false,
      errorKind: 'false_not_ready',
    });
    expect(classifySampleState(0)).toBe('empty');
    expect(classifySampleState(1)).toBe('single');
    expect(classifySampleState(4)).toBe('small_sample');
    expect(classifySampleState(5)).toBe('calibrated');
  });
});
