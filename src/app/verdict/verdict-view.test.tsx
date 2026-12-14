import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { VerdictView, type VerdictTopicItem } from './verdict-view';
import type { TopicVerdict } from '@/lib/verdict/types';
import type { TrendSeriesItem } from '@/lib/dashboard/types';

function makeVerdict(overrides: Partial<TopicVerdict> = {}): TopicVerdict {
  return {
    topicId: 'system-design',
    topicTitle: 'System design',
    namedBar: {
      id: 'senior-system-design',
      topicId: 'system-design',
      title: 'Senior system design loop at a big tech company',
      targetLevel: 'senior',
      description: 'Evaluates scalable distributed systems.',
      expectations: ['Horizontal scaling'],
    },
    status: 'NOT_READY',
    blockingReason:
      '2 concepts below senior standard: Cache invalidation (42.0) and Consensus & Raft (55.0).',
    calibration: {
      status: 'uncalibrated',
      sampleSize: 0,
      label: 'Uncalibrated · based on 0 real outcomes',
      accuracyPercent: null,
    },
    evidence: {
      assessedCount: 8,
      totalCount: 10,
      coveragePercent: 80,
      topicScore: 68.5,
      measuredSessionCount: 3,
      averageSessionScore: 6.9,
      failingConcepts: [
        { id: 'cache-invalidation', title: 'Cache invalidation', score: 42 },
        { id: 'consensus-raft', title: 'Consensus & Raft', score: 55 },
      ],
      lowestDimension: { name: 'tradeoffs', averageScore: 6.4 },
      recentScoreDelta: -0.6,
      isRegression: true,
    },
    evaluatedAt: new Date('2026-09-20T12:00:00.000Z'),
    ...overrides,
  };
}

function makeTrend(overrides: Partial<TrendSeriesItem> = {}): TrendSeriesItem {
  return {
    topicId: 'system-design',
    topicTitle: 'System design',
    sessionCount: 3,
    practiceCount: 1,
    partialCount: 1,
    state: 'series',
    points: [
      { sessionId: 's1', score: 7.4, x: 8, y: 20 },
      { sessionId: 's2', score: 6.8, x: 312, y: 38 },
    ],
    svgPath: 'M 8 20 312 38',
    delta: 0.6,
    direction: 'down',
    isRegression: true,
    deltaLabel: 'Across 3 sessions',
    ariaLabel:
      'System design overall score declined from 7.4 to 6.8 across 3 measured sessions.',
    ...overrides,
  };
}

describe('VerdictView', () => {
  it('renders header, summary telemetry, and verdict cards with regression trends', () => {
    const items: VerdictTopicItem[] = [
      {
        verdict: makeVerdict(),
        trend: makeTrend(),
      },
      {
        verdict: makeVerdict({
          topicId: 'postgres',
          topicTitle: 'Postgres',
          namedBar: {
            id: 'senior-postgres',
            topicId: 'postgres',
            title:
              'Senior database architecture & query optimization loop at a tech company',
            targetLevel: 'senior',
            description: 'Evaluates query execution plans.',
            expectations: ['EXPLAIN ANALYZE'],
          },
          status: 'PASS',
          blockingReason: null,
          evidence: {
            assessedCount: 9,
            totalCount: 10,
            coveragePercent: 90,
            topicScore: 84.0,
            measuredSessionCount: 4,
            averageSessionScore: 8.1,
            failingConcepts: [],
            lowestDimension: { name: 'depth', averageScore: 7.8 },
            recentScoreDelta: 0.5,
            isRegression: false,
          },
        }),
        trend: makeTrend({
          topicId: 'postgres',
          topicTitle: 'Postgres',
          sessionCount: 4,
          practiceCount: 0,
          partialCount: 0,
          delta: 0.5,
          direction: 'up',
          isRegression: false,
          deltaLabel: 'Across 4 sessions',
          ariaLabel:
            'Postgres overall score increased from 7.6 to 8.1 across 4 measured sessions.',
        }),
      },
    ];

    render(<VerdictView items={items} />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Senior interview bar verdicts',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/',
    );
    expect(
      screen.getByRole('link', { name: 'Accuracy log →' }),
    ).toHaveAttribute('href', '/outcomes');
    expect(
      screen.getAllByRole('link', { name: 'Record real outcome' })[0],
    ).toHaveAttribute('href', '/outcomes');

    const summary = screen.getByRole('region', { name: 'Verdict summary' });
    expect(within(summary).getByText('2')).toBeInTheDocument();
    expect(
      within(summary).getByText('Uncalibrated · 0 real outcomes'),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { level: 2, name: 'System design' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/2 concepts below senior standard/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /3 measured sessions · 1 practice, 1 partial, not counted/,
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Postgres' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('All senior bar criteria are currently met.'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('article', { name: 'Postgres' })).getByRole(
        'link',
        { name: 'Record real outcome' },
      ),
    ).toHaveAttribute('href', '/outcomes?topic=postgres');
  });

  it('highlights the active topic card when activeTopicId matches', () => {
    const items: VerdictTopicItem[] = [
      { verdict: makeVerdict(), trend: makeTrend() },
      {
        verdict: makeVerdict({
          topicId: 'nodejs',
          topicTitle: 'Node.js',
        }),
        trend: makeTrend({ topicId: 'nodejs', topicTitle: 'Node.js' }),
      },
    ];

    render(<VerdictView items={items} activeTopicId="nodejs" />);

    const systemCard = screen.getByRole('article', { name: 'System design' });
    const nodeCard = screen.getByRole('article', { name: 'Node.js' });

    expect(systemCard).not.toHaveAttribute('data-highlighted');
    expect(nodeCard).toHaveAttribute('data-highlighted', 'true');
  });

  it('renders error alert and retry link when error is true', () => {
    render(<VerdictView items={[]} error={true} />);

    const alert = screen.getByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(
      screen.getByText('Readiness verdicts are unavailable.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retry' })).toHaveAttribute(
      'href',
      '/verdict',
    );
  });
});
