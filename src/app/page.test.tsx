import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DashboardData } from '@/lib/dashboard/types';

const mockUser = {
  id: 'user-1',
  email: 'test@loop.local',
  name: 'Test User',
  activeTopics: ['system-design', 'backend-rest-apis'],
};

const getDashboardDataMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockImplementation(async () => mockUser),
}));

vi.mock('@/lib/dashboard', () => ({
  getDashboardData: (...args: unknown[]) => getDashboardDataMock(...args),
}));

const { default: DashboardPage } = await import('./page');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('DashboardPage', () => {
  it('renders Day One state when user has no measured evidence', async () => {
    const mockData: DashboardData = {
      topicReadiness: {
        measured: [],
        unmeasured: [
          {
            topicId: 'system-design',
            title: 'System design',
            score: null,
            formattedScore: null,
            assessedCount: 0,
            totalCount: 12,
            measured: false,
          },
        ],
        measuredCount: 0,
        unmeasuredCount: 1,
      },
      recommendation: {
        kind: 'baseline',
        eyebrow: 'Do this now',
        title: 'Establish your interview baseline',
        description:
          'Choose a topic, interviewer style and length, then enter the room directly.',
        ctaLabel: 'Start interview',
        ctaHref: '/start-interview',
      },
      trends: [
        {
          topicId: 'overall',
          topicTitle: 'Interview trend',
          sessionCount: 0,
          practiceCount: 0,
          partialCount: 0,
          state: 'empty',
          points: [],
          ariaLabel: 'No measured sessions recorded yet.',
        },
      ],
      reviewQueue: {
        count: 0,
        dueConcepts: [],
        summaryCopy: 'No concepts are due for review.',
        dimensionNote:
          'Overall scores combine correctness, depth, tradeoffs and communication.',
      },
      isReportPending: false,
    };

    getDashboardDataMock.mockResolvedValue(mockData);

    const jsx = await DashboardPage();
    render(jsx);

    expect(
      screen.getByRole('heading', { level: 1, name: 'What to do now' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Establish your interview baseline'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Start interview' }),
    ).toHaveAttribute('href', '/start-interview');
    expect(
      screen.getByText('Trend appears after two measured sessions'),
    ).toBeInTheDocument();
  });

  it('renders measured and unmeasured bands when partially measured', async () => {
    const mockData: DashboardData = {
      topicReadiness: {
        measured: [
          {
            topicId: 'system-design',
            title: 'System design',
            score: 62,
            formattedScore: '6.2 / 10',
            assessedCount: 2,
            totalCount: 12,
            measured: true,
          },
        ],
        unmeasured: [
          {
            topicId: 'backend-rest-apis',
            title: 'Backend & REST APIs',
            score: null,
            formattedScore: null,
            assessedCount: 0,
            totalCount: 10,
            measured: false,
          },
        ],
        measuredCount: 1,
        unmeasuredCount: 1,
      },
      recommendation: {
        kind: 'measure',
        eyebrow: 'Do this now',
        title: 'Measure Backend & REST APIs',
        description: 'Add evidence for an unmeasured topic.',
        ctaLabel: 'Start interview',
        ctaHref: '/start-interview?topic=backend-rest-apis',
      },
      trends: [
        {
          topicId: 'system-design',
          topicTitle: 'System design',
          sessionCount: 1,
          practiceCount: 0,
          partialCount: 0,
          state: 'single',
          points: [{ sessionId: 's1', score: 6.2, x: 160, y: 36 }],
          singlePointScore: 6.2,
          ariaLabel: 'One measured System design session scored 6.2.',
        },
      ],
      reviewQueue: {
        count: 0,
        dueConcepts: [],
        summaryCopy: 'No concepts are due for review.',
        dimensionNote: 'Overall scores combine dimensions.',
      },
      isReportPending: false,
    };

    getDashboardDataMock.mockResolvedValue(mockData);

    const jsx = await DashboardPage();
    render(jsx);

    expect(screen.getByText('6.2 / 10')).toBeInTheDocument();
    expect(screen.getByText('Measure Backend & REST APIs')).toBeInTheDocument();
    expect(screen.getByText('1 measured · 1 unmeasured')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'View readiness verdicts' }),
    ).toHaveAttribute('href', '/verdict');
    expect(
      screen.getByRole('link', { name: 'Real interview outcomes' }),
    ).toHaveAttribute('href', '/outcomes');
    expect(
      screen.getByRole('link', { name: 'Evaluator feedback' }),
    ).toHaveAttribute('href', '/feedback');
    expect(screen.getByRole('link', { name: /System design/ })).toHaveAttribute(
      'href',
      '/verdict?topic=system-design#system-design',
    );
    expect(
      screen.getByRole('link', { name: /Backend & REST APIs/ }),
    ).toHaveAttribute(
      'href',
      '/verdict?topic=backend-rest-apis#backend-rest-apis',
    );
  });

  it('renders status banner when evaluation is pending', async () => {
    const mockData: DashboardData = {
      topicReadiness: {
        measured: [],
        unmeasured: [],
        measuredCount: 0,
        unmeasuredCount: 0,
      },
      recommendation: {
        kind: 'pending',
        eyebrow: 'Do this now',
        title: 'Clear 3 due reviews',
        description: 'Pending report does not block reviews.',
        ctaLabel: 'Review due concepts',
        ctaHref: '/proficiency',
      },
      trends: [],
      reviewQueue: {
        count: 3,
        dueConcepts: [],
        summaryCopy: 'Cache invalidation, idempotency and query planning.',
        dimensionNote: 'Overall scores combine dimensions.',
      },
      isReportPending: true,
    };

    getDashboardDataMock.mockResolvedValue(mockData);

    const jsx = await DashboardPage();
    render(jsx);

    expect(
      screen.getByText('Your report is being prepared.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'The current topic readings and trends remain unchanged until the report is available.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Clear 3 due reviews')).toBeInTheDocument();
  });

  it('renders error banner when loading dashboard data fails', async () => {
    getDashboardDataMock.mockRejectedValue(new Error('DB connection failed'));

    const jsx = await DashboardPage();
    render(jsx);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByText('Dashboard data is unavailable.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Reload the latest evidence')).toBeInTheDocument();
  });
});
