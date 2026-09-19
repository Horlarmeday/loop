import { describe, expect, it } from 'vitest';
import { filterMeasuredSessions } from './filter';

describe('filterMeasuredSessions', () => {
  it('includes normal completed sessions with valid reports', () => {
    const sessions = [
      {
        id: 'sess-1',
        status: 'COMPLETED',
        practice: false,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        report: {
          overall: 8,
          dimensions: {
            correctness: 8,
            depth: 7,
            tradeoffs: 8,
            communication: 9,
          },
          partial: false,
        },
      },
    ];

    const result = filterMeasuredSessions(sessions);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      id: 'sess-1',
      startedAt: new Date('2026-09-01T10:00:00Z'),
      score: 8.0,
      dimensions: {
        correctness: 8,
        depth: 7,
        tradeoffs: 8,
        communication: 9,
      },
    });
  });

  it('strictly excludes practice sessions', () => {
    const sessions = [
      {
        id: 'sess-practice',
        status: 'COMPLETED',
        practice: true,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        report: {
          overall: 9,
          dimensions: {
            correctness: 9,
            depth: 9,
            tradeoffs: 9,
            communication: 9,
          },
          partial: false,
        },
      },
    ];

    const result = filterMeasuredSessions(sessions);
    expect(result).toHaveLength(0);
  });

  it('strictly excludes baseline onboarding sessions', () => {
    const sessions = [
      {
        id: 'sess-baseline',
        status: 'COMPLETED',
        practice: false,
        baseline: true,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        report: {
          overall: 7,
          dimensions: {
            correctness: 7,
            depth: 7,
            tradeoffs: 7,
            communication: 7,
          },
          partial: false,
        },
      },
    ];

    const result = filterMeasuredSessions(sessions);
    expect(result).toHaveLength(0);
  });

  it('strictly excludes partial sessions marked with report.partial: true', () => {
    const sessions = [
      {
        id: 'sess-partial-1',
        status: 'COMPLETED',
        practice: false,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        report: {
          overall: 7,
          dimensions: {
            correctness: 7,
            depth: 7,
            tradeoffs: 7,
            communication: 7,
          },
          partial: true,
        },
      },
    ];

    const result = filterMeasuredSessions(sessions);
    expect(result).toHaveLength(0);
  });

  it('strictly excludes abandoned and failed sessions', () => {
    const sessions = [
      {
        id: 'sess-abandoned',
        status: 'ABANDONED',
        practice: false,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        report: {
          overall: 6,
          dimensions: {
            correctness: 6,
            depth: 6,
            tradeoffs: 6,
            communication: 6,
          },
          partial: false,
        },
      },
      {
        id: 'sess-failed',
        status: 'FAILED',
        practice: false,
        startedAt: new Date('2026-09-01T11:00:00Z'),
        report: null,
      },
      {
        id: 'sess-manual-end',
        status: 'COMPLETED',
        practice: false,
        startedAt: new Date('2026-09-01T12:00:00Z'),
        state: { completionReason: 'MANUAL_END' },
        report: {
          overall: 8,
          dimensions: {
            correctness: 8,
            depth: 8,
            tradeoffs: 8,
            communication: 8,
          },
          partial: false,
        },
      },
    ];

    const result = filterMeasuredSessions(sessions);
    expect(result).toHaveLength(0);
  });

  it('sorts measured sessions chronologically', () => {
    const sessions = [
      {
        id: 'sess-later',
        status: 'COMPLETED',
        practice: false,
        startedAt: new Date('2026-09-02T10:00:00Z'),
        report: {
          dimensions: {
            correctness: 8,
            depth: 8,
            tradeoffs: 8,
            communication: 8,
          },
        },
      },
      {
        id: 'sess-earlier',
        status: 'COMPLETED',
        practice: false,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        report: {
          dimensions: {
            correctness: 6,
            depth: 6,
            tradeoffs: 6,
            communication: 6,
          },
        },
      },
    ];

    const result = filterMeasuredSessions(sessions);
    expect(result.map((s) => s.id)).toEqual(['sess-earlier', 'sess-later']);
  });
});
