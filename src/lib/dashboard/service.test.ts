import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient, SessionWithReport } from './service';
import type { TopicReadinessItem } from './types';

const getTopicReadinessMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {},
}));

vi.mock('@/lib/curriculum', () => ({
  getAllConcepts: vi.fn(),
  getTopics: vi.fn(),
  getUserActiveTopics: vi.fn(),
}));

vi.mock('@/lib/proficiency', () => ({
  getTopicReadiness: (...args: unknown[]) => getTopicReadinessMock(...args),
}));

const {
  calculateSessionScore,
  computeTrendSeries,
  deriveRecommendation,
  getDashboardData,
  getInterviewHistoryData,
  getProficiencyMapData,
} = await import('./service');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('calculateSessionScore', () => {
  it('calculates the arithmetic mean of the 4 evaluator dimensions rounded to 1 decimal place', () => {
    const report = {
      dimensions: {
        correctness: 6,
        depth: 7,
        tradeoffs: 6,
        communication: 6,
      },
      overall: 6,
    };
    // (6 + 7 + 6 + 6) / 4 = 6.25 -> 6.3
    expect(calculateSessionScore(report)).toBe(6.3);

    const report2 = {
      dimensions: {
        correctness: 5,
        depth: 6,
        tradeoffs: 5,
        communication: 5,
      },
      overall: 5,
    };
    // 21 / 4 = 5.25 -> 5.3
    expect(calculateSessionScore(report2)).toBe(5.3);

    const report3 = {
      dimensions: {
        correctness: 7,
        depth: 7,
        tradeoffs: 7,
        communication: 7,
      },
      overall: 7,
    };
    expect(calculateSessionScore(report3)).toBe(7.0);
  });

  it('falls back to overall if dimensions are missing or invalid', () => {
    expect(calculateSessionScore({ overall: 8 })).toBe(8.0);
    expect(calculateSessionScore({ dimensions: null, overall: 6 })).toBe(6.0);
    expect(calculateSessionScore(null)).toBeNull();
  });
});

describe('computeTrendSeries', () => {
  it('returns state "empty" when no measured sessions exist', () => {
    const result = computeTrendSeries({
      topicId: 'system-design',
      topicTitle: 'System design',
      sessions: [],
    });

    expect(result.state).toBe('empty');
    expect(result.sessionCount).toBe(0);
    expect(result.practiceCount).toBe(0);
    expect(result.partialCount).toBe(0);
  });

  it('counts practice and partial sessions as exclusions and excludes them from the trend points', () => {
    const sessions: SessionWithReport[] = [
      {
        id: 's1',
        practice: true,
        baseline: false,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        endedAt: new Date('2026-09-01T10:30:00Z'),
        config: { topic: 'system-design' },
        state: null,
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
        id: 's2',
        practice: false,
        baseline: false,
        startedAt: new Date('2026-09-02T10:00:00Z'),
        endedAt: new Date('2026-09-02T10:30:00Z'),
        config: { topic: 'system-design' },
        state: { completionReason: 'MANUAL_END' },
        report: {
          overall: 5,
          dimensions: {
            correctness: 5,
            depth: 5,
            tradeoffs: 5,
            communication: 5,
          },
          partial: true,
        },
      },
      {
        id: 's3',
        practice: false,
        baseline: false,
        startedAt: new Date('2026-09-03T10:00:00Z'),
        endedAt: new Date('2026-09-03T10:30:00Z'),
        config: { topic: 'system-design' },
        state: null,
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

    const result = computeTrendSeries({
      topicId: 'system-design',
      topicTitle: 'System design',
      sessions,
    });

    expect(result.state).toBe('single');
    expect(result.sessionCount).toBe(1);
    expect(result.practiceCount).toBe(1);
    expect(result.partialCount).toBe(1);
    expect(result.singlePointScore).toBe(7.0);
  });

  it('labels small movement (|delta| <= 0.4) as within evaluator variance', () => {
    const sessions: SessionWithReport[] = [
      {
        id: 's1',
        practice: false,
        baseline: false,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        endedAt: null,
        config: { topic: 'backend-rest-apis' },
        state: null,
        report: {
          overall: 5,
          dimensions: {
            correctness: 5,
            depth: 6,
            tradeoffs: 5,
            communication: 6,
          },
          partial: false,
        },
      },
      {
        id: 's2',
        practice: false,
        baseline: false,
        startedAt: new Date('2026-09-02T10:00:00Z'),
        endedAt: null,
        config: { topic: 'backend-rest-apis' },
        state: null,
        report: {
          overall: 6,
          dimensions: {
            correctness: 6,
            depth: 6,
            tradeoffs: 6,
            communication: 5,
          },
          partial: false,
        },
      },
    ];

    const result = computeTrendSeries({
      topicId: 'backend-rest-apis',
      topicTitle: 'Backend & REST APIs',
      sessions,
    });

    expect(result.state).toBe('series');
    expect(result.sessionCount).toBe(2);
    expect(result.delta).toBe(0.3);
    expect(result.direction).toBe('up');
    expect(result.isRegression).toBe(false);
    expect(result.deltaLabel).toBe('Within evaluator variance');
    expect(result.ariaLabel).toContain('within evaluator variance');
  });

  it('labels small downward movement within variance with direction down', () => {
    const sessions: SessionWithReport[] = [
      {
        id: 's1',
        practice: false,
        baseline: false,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        endedAt: null,
        config: { topic: 'backend-rest-apis' },
        state: null,
        report: {
          overall: 6,
          dimensions: {
            correctness: 6,
            depth: 6,
            tradeoffs: 6,
            communication: 5,
          },
          partial: false,
        },
      },
      {
        id: 's2',
        practice: false,
        baseline: false,
        startedAt: new Date('2026-09-02T10:00:00Z'),
        endedAt: null,
        config: { topic: 'backend-rest-apis' },
        state: null,
        report: {
          overall: 5,
          dimensions: {
            correctness: 5,
            depth: 6,
            tradeoffs: 5,
            communication: 6,
          },
          partial: false,
        },
      },
    ];

    const result = computeTrendSeries({
      topicId: 'backend-rest-apis',
      topicTitle: 'Backend & REST APIs',
      sessions,
    });

    expect(result.state).toBe('series');
    expect(result.delta).toBe(0.3);
    expect(result.direction).toBe('down');
    expect(result.isRegression).toBe(false);
    expect(result.deltaLabel).toBe('Within evaluator variance');
  });

  it('detects sustained regression (delta < -0.4)', () => {
    const sessions: SessionWithReport[] = [
      {
        id: 's1',
        practice: false,
        baseline: false,
        startedAt: new Date('2026-09-01T10:00:00Z'),
        endedAt: null,
        config: { topic: 'nodejs' },
        state: null,
        report: {
          overall: 7,
          dimensions: {
            correctness: 8,
            depth: 7,
            tradeoffs: 7,
            communication: 7,
          },
          partial: false,
        },
      },
      {
        id: 's2',
        practice: false,
        baseline: false,
        startedAt: new Date('2026-09-02T10:00:00Z'),
        endedAt: null,
        config: { topic: 'nodejs' },
        state: null,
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
    ];

    const result = computeTrendSeries({
      topicId: 'nodejs',
      topicTitle: 'Node.js',
      sessions,
    });

    expect(result.state).toBe('series');
    expect(result.delta).toBe(1.3);
    expect(result.direction).toBe('down');
    expect(result.isRegression).toBe(true);
    expect(result.deltaLabel).toBe('Across 2 sessions');
    expect(result.ariaLabel).toContain('declined');
  });
});

describe('deriveRecommendation', () => {
  it('Priority 1: recommends establishing baseline if baseline is incomplete', () => {
    const rec = deriveRecommendation({
      hasBaseline: false,
      isReportPending: false,
      trends: [],
      dueConcepts: [
        {
          id: 'c1',
          title: 'Cache invalidation',
          score: 50,
          topicId: 'system-design',
        },
      ],
      unmeasuredActiveTopics: [],
    });

    expect(rec.kind).toBe('baseline');
    expect(rec.title).toBe('Establish your interview baseline');
    expect(rec.ctaLabel).toBe('Start interview');
    expect(rec.ctaHref).toBe('/start-interview');
  });

  it('Priority 2: recommends clearing reviews if report is pending and reviews exist', () => {
    const rec = deriveRecommendation({
      hasBaseline: true,
      isReportPending: true,
      trends: [],
      dueConcepts: [
        {
          id: 'c1',
          title: 'Stream backpressure',
          score: 58,
          topicId: 'nodejs',
        },
      ],
      unmeasuredActiveTopics: [],
    });

    expect(rec.kind).toBe('pending');
    expect(rec.title).toBe('Clear 1 due review');
    expect(rec.ctaLabel).toBe('Review due concepts');
    expect(rec.ctaHref).toBe('/proficiency');
  });

  it('Priority 3: recommends reviewing regressed topic if regression is detected', () => {
    const rec = deriveRecommendation({
      hasBaseline: true,
      isReportPending: false,
      trends: [
        {
          topicId: 'nodejs',
          topicTitle: 'Node.js',
          sessionCount: 5,
          practiceCount: 0,
          partialCount: 0,
          state: 'series',
          points: [],
          isRegression: true,
          ariaLabel: 'Node.js declined',
        },
      ],
      dueConcepts: [
        { id: 'c1', title: 'Backpressure', score: 55, topicId: 'nodejs' },
      ],
      unmeasuredActiveTopics: [],
    });

    expect(rec.kind).toBe('regression');
    expect(rec.title).toBe('Review Node.js Backpressure');
    expect(rec.ctaLabel).toBe('Open review context');
    expect(rec.ctaHref).toBe('/proficiency');
  });

  it('Priority 4: recommends drilling lowest-scoring concept if due concepts exist', () => {
    const rec = deriveRecommendation({
      hasBaseline: true,
      isReportPending: false,
      trends: [],
      dueConcepts: [
        {
          id: 'c1',
          title: 'Cache Invalidation',
          score: 48,
          topicId: 'system-design',
        },
      ],
      unmeasuredActiveTopics: [],
    });

    expect(rec.kind).toBe('drill');
    expect(rec.title).toBe('Drill cache invalidation');
    expect(rec.ctaLabel).toBe('Start drill');
    expect(rec.ctaHref).toBe('/lesson?concept=c1&topic=system-design');
  });

  it('Priority 5: recommends measuring unmeasured active topic if one exists', () => {
    const unmeasured: TopicReadinessItem[] = [
      {
        topicId: 'frontend-internals',
        title: 'Frontend internals',
        score: null,
        formattedScore: null,
        assessedCount: 0,
        totalCount: 10,
        measured: false,
      },
    ];

    const rec = deriveRecommendation({
      hasBaseline: true,
      isReportPending: false,
      trends: [],
      dueConcepts: [],
      unmeasuredActiveTopics: unmeasured,
    });

    expect(rec.kind).toBe('measure');
    expect(rec.title).toBe('Measure Frontend internals');
    expect(rec.ctaLabel).toBe('Start interview');
    expect(rec.ctaHref).toBe('/start-interview?topic=frontend-internals');
  });

  it('Priority 6: routine default is starting an interview', () => {
    const rec = deriveRecommendation({
      hasBaseline: true,
      isReportPending: false,
      trends: [],
      dueConcepts: [],
      unmeasuredActiveTopics: [],
    });

    expect(rec.kind).toBe('start');
    expect(rec.title).toBe('Start an interview');
    expect(rec.ctaLabel).toBe('Start interview');
    expect(rec.ctaHref).toBe('/start-interview');
  });
});

describe('getDashboardData', () => {
  it('loads dashboard data aggregating readiness, queue, trends, and recommendation', async () => {
    getTopicReadinessMock
      .mockResolvedValueOnce({
        topicId: 'system-design',
        score: 62.0,
        assessedCount: 2,
        totalCount: 12,
      })
      .mockResolvedValueOnce({
        topicId: 'backend-rest-apis',
        score: 58.0,
        assessedCount: 1,
        totalCount: 10,
      });

    const mockDb = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'user-1',
          activeTopics: ['system-design', 'backend-rest-apis'],
        }),
      },
      session: {
        findFirst: vi.fn().mockResolvedValue({ id: 'sess-baseline' }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 's1',
            practice: false,
            baseline: false,
            startedAt: new Date('2026-09-10T10:00:00Z'),
            endedAt: new Date('2026-09-10T10:30:00Z'),
            config: { topic: 'system-design' },
            state: null,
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
        ]),
      },
      reportJob: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      userConceptProficiency: {
        findMany: vi.fn().mockResolvedValue([
          {
            conceptId: 'cache-invalidation',
            score: 55,
            assessed: true,
            concept: {
              id: 'cache-invalidation',
              title: 'Cache invalidation',
              topicId: 'system-design',
            },
          },
        ]),
      },
    };

    const data = await getDashboardData(
      'user-1',
      mockDb as unknown as DbClient,
    );

    expect(data.isReportPending).toBe(false);
    expect(data.reviewQueue.count).toBe(1);
    expect(data.reviewQueue.dueConcepts[0].title).toBe('Cache invalidation');
    expect(data.trends.length).toBeGreaterThan(0);
    expect(data.recommendation).toBeDefined();
  });

  it('attributes baseline sessions across all user active topics for trend data', async () => {
    getTopicReadinessMock
      .mockResolvedValueOnce({
        topicId: 'system-design',
        score: 65.0,
        assessedCount: 2,
        totalCount: 12,
      })
      .mockResolvedValueOnce({
        topicId: 'backend-rest-apis',
        score: 60.0,
        assessedCount: 1,
        totalCount: 10,
      });

    const mockDb = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'user-1',
          activeTopics: ['system-design', 'backend-rest-apis'],
        }),
      },
      session: {
        findFirst: vi.fn().mockResolvedValue({ id: 'sess-baseline' }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'sess-baseline',
            practice: false,
            baseline: true,
            startedAt: new Date('2026-09-01T10:00:00Z'),
            endedAt: new Date('2026-09-01T10:30:00Z'),
            config: {
              topic: 'baseline',
              activeTopics: ['system-design', 'backend-rest-apis'],
            },
            state: null,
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
        ]),
      },
      reportJob: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      userConceptProficiency: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };

    const data = await getDashboardData(
      'user-1',
      mockDb as unknown as DbClient,
    );

    // Both system-design and backend-rest-apis should receive the baseline session
    expect(data.trends.length).toBe(2);
    const sdTrend = data.trends.find((t) => t.topicId === 'system-design');
    const apiTrend = data.trends.find((t) => t.topicId === 'backend-rest-apis');
    expect(sdTrend?.sessionCount).toBe(1);
    expect(apiTrend?.sessionCount).toBe(1);
  });
});

describe('getProficiencyMapData', () => {
  it('groups all concepts by topic and formats measured state', async () => {
    const mockDb = {
      concept: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'capacity-estimation',
            topicId: 'system-design',
            title: 'Capacity estimation',
          },
          {
            id: 'cache-invalidation',
            topicId: 'system-design',
            title: 'Cache invalidation',
          },
        ]),
      },
      userConceptProficiency: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { conceptId: 'capacity-estimation', score: 64, assessed: true },
          ]),
      },
    };

    const data = await getProficiencyMapData(
      'user-1',
      mockDb as unknown as DbClient,
    );

    expect(data.totalConcepts).toBe(2);
    expect(data.totalMeasured).toBe(1);
    const sdGroup = data.topics.find((t) => t.topicId === 'system-design');
    expect(sdGroup).toBeDefined();
    expect(sdGroup?.measuredCount).toBe(1);
    expect(sdGroup?.concepts[0].assessed).toBe(true);
    expect(sdGroup?.concepts[0].formattedScore).toBe('6.4');
  });
});

describe('getInterviewHistoryData', () => {
  it('formats sessions with class markers and scores', async () => {
    const mockDb = {
      session: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'sess-1',
            status: 'COMPLETED',
            practice: false,
            baseline: false,
            startedAt: new Date('2026-09-15T09:00:00Z'),
            endedAt: new Date('2026-09-15T09:42:00Z'),
            config: { topic: 'system-design' },
            state: null,
            report: {
              overall: 6,
              dimensions: {
                correctness: 6,
                depth: 7,
                tradeoffs: 6,
                communication: 6,
              },
              partial: false,
            },
            messages: [
              { content: 'Design a distributed notifications system' },
            ],
          },
          {
            id: 'sess-2',
            status: 'COMPLETED',
            practice: true,
            baseline: false,
            startedAt: new Date('2026-09-14T09:00:00Z'),
            endedAt: new Date('2026-09-14T09:27:00Z'),
            config: { topic: 'backend-rest-apis' },
            state: null,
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
            messages: [{ content: 'Design idempotent payments API' }],
          },
          {
            id: 'sess-3',
            status: 'FAILED',
            practice: false,
            baseline: false,
            startedAt: new Date('2026-09-13T09:00:00Z'),
            endedAt: new Date('2026-09-13T09:15:00Z'),
            config: { topic: 'system-design' },
            state: { completionReason: 'MANUAL_END' },
            report: {
              overall: 5,
              dimensions: {
                correctness: 5,
                depth: 5,
                tradeoffs: 5,
                communication: 5,
              },
              partial: true,
            },
            messages: [{ content: 'Design a rate limiter' }],
          },
        ]),
      },
    };

    const history = await getInterviewHistoryData(
      'user-1',
      mockDb as unknown as DbClient,
      50,
    );

    expect(mockDb.session.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', type: 'INTERVIEW' },
        take: 50,
      }),
    );
    expect(history.length).toBe(3);
    expect(history[0].sessionClass).toBe('normal');
    expect(history[0].scoreLabel).toBe('6.3');
    expect(history[1].sessionClass).toBe('practice');
    expect(history[1].scoreLabel).toBe('Excluded');
    expect(history[2].sessionClass).toBe('partial');
    expect(history[2].scoreLabel).toBe('Excluded');
  });
});
