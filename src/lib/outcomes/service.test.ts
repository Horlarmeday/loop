import { beforeEach, describe, expect, it, vi } from 'vitest';

const createMock = vi.fn();
const findManyMock = vi.fn();
const getTopicVerdictMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    realInterviewOutcome: {
      create: createMock,
      findMany: findManyMock,
    },
  },
}));

vi.mock('@/lib/verdict/service', () => ({
  getTopicVerdict: (...args: unknown[]) => getTopicVerdictMock(...args),
}));

const {
  getPredictionAccuracyData,
  listRealInterviewOutcomes,
  recordRealInterviewOutcome,
} = await import('./service');

describe('Outcomes Service (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('captures standing verdict per topic at record time and errs toward NOT_READY when any topic is NOT_READY', async () => {
    getTopicVerdictMock.mockImplementation(
      async (_userId: string, topicId: string) => {
        if (topicId === 'system-design') {
          return {
            topicId: 'system-design',
            status: 'PASS',
            blockingReason: null,
            namedBar: {
              title: 'Senior system design loop at a big tech company',
            },
            evaluatedAt: new Date('2026-09-20T10:00:00.000Z'),
          };
        }
        return {
          topicId: 'postgres',
          status: 'NOT_READY',
          blockingReason: '1 concept below senior standard: Indexing (61.0).',
          namedBar: {
            title:
              'Senior database architecture & query optimization loop at a tech company',
          },
          evaluatedAt: new Date('2026-09-20T10:00:00.000Z'),
        };
      },
    );

    createMock.mockImplementation(async ({ data }) => ({
      id: 'out-1',
      ...data,
      createdAt: new Date('2026-09-20T10:05:00.000Z'),
      updatedAt: new Date('2026-09-20T10:05:00.000Z'),
    }));

    const result = await recordRealInterviewOutcome({
      userId: 'user-1',
      input: {
        topicIds: ['system-design', 'postgres'],
        date: new Date('2026-09-19T00:00:00.000Z'),
        passed: false,
        notes: 'Struggled on composite index ordering.',
      },
    });

    expect(getTopicVerdictMock).toHaveBeenCalledTimes(2);
    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        topicIds: ['system-design', 'postgres'],
        standingVerdict: 'NOT_READY',
        passed: false,
        notes: 'Struggled on composite index ordering.',
        topicVerdicts: {
          'system-design': {
            status: 'PASS',
            blockingReason: null,
            namedBarTitle: 'Senior system design loop at a big tech company',
            evaluatedAt: '2026-09-20T10:00:00.000Z',
          },
          postgres: {
            status: 'NOT_READY',
            blockingReason: '1 concept below senior standard: Indexing (61.0).',
            namedBarTitle:
              'Senior database architecture & query optimization loop at a tech company',
            evaluatedAt: '2026-09-20T10:00:00.000Z',
          },
        },
      }),
    });

    expect(result.standingVerdict).toBe('NOT_READY');
    expect(result.topicVerdicts['system-design'].status).toBe('PASS');
    expect(result.topicVerdicts['postgres'].status).toBe('NOT_READY');
  });

  it('captures standingVerdict PASS only when every covered topic is PASS', async () => {
    getTopicVerdictMock.mockResolvedValue({
      topicId: 'nodejs',
      status: 'PASS',
      blockingReason: null,
      namedBar: { title: 'Senior Node.js runtime loop' },
      evaluatedAt: new Date('2026-09-20T10:00:00.000Z'),
    });

    createMock.mockImplementation(async ({ data }) => ({
      id: 'out-2',
      ...data,
      createdAt: new Date('2026-09-20T10:05:00.000Z'),
      updatedAt: new Date('2026-09-20T10:05:00.000Z'),
    }));

    const result = await recordRealInterviewOutcome({
      userId: 'user-1',
      input: {
        topicIds: ['nodejs'],
        date: new Date('2026-09-19T00:00:00.000Z'),
        passed: true,
        notes: null,
      },
    });

    expect(result.standingVerdict).toBe('PASS');
  });

  it('reads stored outcomes and accuracy without ever recomputing verdicts', async () => {
    findManyMock.mockResolvedValue([
      {
        id: 'out-1',
        userId: 'user-1',
        topicIds: ['system-design'],
        date: new Date('2026-09-18T00:00:00.000Z'),
        passed: false,
        standingVerdict: 'PASS',
        topicVerdicts: {
          'system-design': {
            status: 'PASS',
            blockingReason: null,
            namedBarTitle: 'Senior system design loop at a big tech company',
            evaluatedAt: '2026-09-18T00:00:00.000Z',
          },
        },
        notes: 'Timed out on back-of-envelope math',
        createdAt: new Date('2026-09-18T12:00:00.000Z'),
        updatedAt: new Date('2026-09-18T12:00:00.000Z'),
      },
    ]);

    const outcomes = await listRealInterviewOutcomes('user-1');
    const summary = await getPredictionAccuracyData('user-1');

    expect(getTopicVerdictMock).not.toHaveBeenCalled();
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].standingVerdict).toBe('PASS');
    expect(summary.accuracy.sampleSize).toBe(1);
    expect(summary.accuracy.hitRatePercent).toBeNull();
    expect(summary.accuracy.falsePasses).toBe(1);
  });
});
