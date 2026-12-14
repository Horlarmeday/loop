import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DashboardData } from '@/lib/dashboard/types';
import type { TopicVerdict } from '@/lib/verdict/types';

const mockUser = {
  id: 'user-1',
  email: 'test@loop.local',
  name: 'Test User',
  activeTopics: ['system-design', 'postgres'],
};

const getUserVerdictsMock = vi.fn();
const getDashboardDataMock = vi.fn();
const listRealInterviewOutcomesMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockImplementation(async () => mockUser),
}));

vi.mock('@/lib/verdict', () => ({
  getUserVerdicts: (...args: unknown[]) => getUserVerdictsMock(...args),
}));

vi.mock('@/lib/dashboard', () => ({
  getDashboardData: (...args: unknown[]) => getDashboardDataMock(...args),
}));

vi.mock('@/lib/outcomes', () => ({
  listRealInterviewOutcomes: (...args: unknown[]) =>
    listRealInterviewOutcomesMock(...args),
}));

const { default: VerdictPage } = await import('./page');

function makeVerdict(topicId: string, topicTitle: string): TopicVerdict {
  return {
    topicId,
    topicTitle,
    namedBar: {
      id: `senior-${topicId}`,
      topicId,
      title: `Senior ${topicTitle} loop at a big tech company`,
      targetLevel: 'senior',
      description: 'Evaluates senior execution.',
      expectations: ['Tradeoffs'],
    },
    status: 'NOT_READY',
    blockingReason: `Zero concepts have been assessed in ${topicTitle}.`,
    calibration: {
      status: 'uncalibrated',
      sampleSize: 0,
      label: 'Uncalibrated · based on 0 real outcomes',
      accuracyPercent: null,
    },
    evidence: {
      assessedCount: 0,
      totalCount: 10,
      coveragePercent: 0,
      topicScore: null,
      measuredSessionCount: 0,
      averageSessionScore: null,
      failingConcepts: [],
      lowestDimension: null,
      recentScoreDelta: null,
      isRegression: false,
    },
    evaluatedAt: new Date('2026-09-20T12:00:00.000Z'),
  };
}

function makeDashboardData(
  trends: DashboardData['trends'] = [],
): DashboardData {
  return {
    topicReadiness: {
      measured: [],
      unmeasured: [],
      measuredCount: 0,
      unmeasuredCount: 0,
    },
    recommendation: {
      kind: 'baseline',
      eyebrow: 'Do this now',
      title: 'Establish your interview baseline',
      description: 'Establish baseline.',
      ctaLabel: 'Start interview',
      ctaHref: '/start-interview',
    },
    trends,
    reviewQueue: {
      count: 0,
      dueConcepts: [],
      summaryCopy: 'No concepts are due for review.',
      dimensionNote: 'Overall scores combine dimensions.',
    },
    isReportPending: false,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  listRealInterviewOutcomesMock.mockResolvedValue([]);
});

describe('VerdictPage', () => {
  it('loads verdicts and trends and synthesizes fallback empty trend for topics absent from trends', async () => {
    getUserVerdictsMock.mockResolvedValue([
      makeVerdict('system-design', 'System design'),
      makeVerdict('postgres', 'Postgres'),
    ]);
    getDashboardDataMock.mockResolvedValue(
      makeDashboardData([
        {
          topicId: 'system-design',
          topicTitle: 'System design',
          sessionCount: 2,
          practiceCount: 0,
          partialCount: 0,
          state: 'series',
          points: [
            { sessionId: 's1', score: 6.5, x: 8, y: 30 },
            { sessionId: 's2', score: 7.2, x: 312, y: 20 },
          ],
          svgPath: 'M 8 30 312 20',
          delta: 0.7,
          direction: 'up',
          isRegression: false,
          deltaLabel: 'Across 2 sessions',
          ariaLabel: 'System design overall score increased from 6.5 to 7.2.',
        },
      ]),
    );

    const jsx = await VerdictPage({});
    render(jsx);

    expect(getUserVerdictsMock).toHaveBeenCalledWith('user-1');
    expect(getDashboardDataMock).toHaveBeenCalledWith('user-1');
    expect(listRealInterviewOutcomesMock).toHaveBeenCalledWith('user-1');

    expect(
      screen.getByRole('heading', { level: 2, name: 'System design' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Across 2 sessions')).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Postgres' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Trend appears after two measured sessions'),
    ).toBeInTheDocument();
  });

  it('highlights the topic matching ?topic= query param', async () => {
    getUserVerdictsMock.mockResolvedValue([
      makeVerdict('system-design', 'System design'),
      makeVerdict('postgres', 'Postgres'),
    ]);
    getDashboardDataMock.mockResolvedValue(makeDashboardData());

    const jsx = await VerdictPage({
      searchParams: Promise.resolve({ topic: 'postgres' }),
    });
    render(jsx);

    expect(
      screen.getByRole('article', { name: 'System design' }),
    ).not.toHaveAttribute('data-highlighted');
    expect(screen.getByRole('article', { name: 'Postgres' })).toHaveAttribute(
      'data-highlighted',
      'true',
    );
  });

  it('renders error alert when loading verdicts fails', async () => {
    getUserVerdictsMock.mockRejectedValue(new Error('DB failure'));
    getDashboardDataMock.mockResolvedValue(makeDashboardData());

    const jsx = await VerdictPage({});
    render(jsx);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByText('Readiness verdicts are unavailable.'),
    ).toBeInTheDocument();
  });

  it('uses distinct recordedOutcomeCount in summary rather than summing multi-topic counts', async () => {
    getUserVerdictsMock.mockResolvedValue([
      {
        ...makeVerdict('system-design', 'System design'),
        calibration: {
          status: 'uncalibrated',
          sampleSize: 1,
          label: 'Uncalibrated · based on 1 real outcome',
          accuracyPercent: 100,
        },
      },
      {
        ...makeVerdict('postgres', 'Postgres'),
        calibration: {
          status: 'uncalibrated',
          sampleSize: 1,
          label: 'Uncalibrated · based on 1 real outcome',
          accuracyPercent: 100,
        },
      },
    ]);
    getDashboardDataMock.mockResolvedValue(makeDashboardData());
    listRealInterviewOutcomesMock.mockResolvedValue([{ id: 'out-1' }]);

    const jsx = await VerdictPage({});
    render(jsx);

    expect(
      screen.getByText('Uncalibrated · 1 real outcome'),
    ).toBeInTheDocument();
  });
});
