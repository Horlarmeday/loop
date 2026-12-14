import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  PredictionAccuracySummary,
  RealInterviewOutcomeRecord,
} from '@/lib/outcomes/types';
import type { TopicVerdict } from '@/lib/verdict/types';

const refreshMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

const { OutcomesView } = await import('./outcomes-view');

function makeVerdict(
  topicId: string,
  topicTitle: string,
  status: 'PASS' | 'NOT_READY' = 'NOT_READY',
): TopicVerdict {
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
    status,
    blockingReason:
      status === 'PASS'
        ? null
        : `1 concept below senior standard in ${topicTitle}.`,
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
      topicScore: 76,
      measuredSessionCount: 2,
      averageSessionScore: 7.4,
      failingConcepts: [],
      lowestDimension: null,
      recentScoreDelta: 0.2,
      isRegression: false,
    },
    evaluatedAt: new Date('2026-09-20T12:00:00.000Z'),
  };
}

function makeAccuracy(
  overrides: Partial<PredictionAccuracySummary> = {},
): PredictionAccuracySummary {
  return {
    sampleSize: 0,
    sampleState: 'empty',
    calibrationThreshold: 5,
    matches: 0,
    mismatches: 0,
    falsePasses: 0,
    falseNotReadies: 0,
    hitRatePercent: null,
    timeline: [],
    byTopic: [],
    ...overrides,
  };
}

describe('OutcomesView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('renders empty state (n = 0) with unmeasured accuracy and standing verdict preview', async () => {
    const user = userEvent.setup();

    render(
      <OutcomesView
        initialOutcomes={[]}
        initialAccuracy={makeAccuracy()}
        standingVerdicts={[
          makeVerdict('system-design', 'System design', 'PASS'),
          makeVerdict('postgres', 'Postgres', 'NOT_READY'),
        ]}
        initialTopicId="system-design"
      />,
    );

    const summary = screen.getByRole('region', {
      name: 'Prediction accuracy summary',
    });
    expect(within(summary).getByText('n = 0')).toBeInTheDocument();
    expect(within(summary).getByText('Not yet measured')).toBeInTheDocument();
    expect(
      screen.getByText('UNCALIBRATED · N = 0 REAL OUTCOMES'),
    ).toBeInTheDocument();

    // Preview starts with system-design PASS
    const preview = screen.getByLabelText('Standing verdict preview');
    expect(
      within(preview).getByRole('status', { name: 'Readiness verdict: Pass' }),
    ).toBeInTheDocument();

    // Selecting postgres as well switches combined preview to NOT READY
    await user.click(screen.getByRole('checkbox', { name: /Postgres/i }));
    expect(
      within(preview).getByRole('status', {
        name: 'Readiness verdict: Not ready',
      }),
    ).toBeInTheDocument();
  });

  it('never renders a percentage hit rate when n = 1', () => {
    const singleOutcome: RealInterviewOutcomeRecord = {
      id: 'out-1',
      userId: 'user-1',
      topicIds: ['system-design'],
      date: new Date('2026-09-18T00:00:00.000Z'),
      passed: true,
      standingVerdict: 'PASS',
      topicVerdicts: {
        'system-design': {
          status: 'PASS',
          blockingReason: null,
          namedBarTitle: 'Senior system design loop at a big tech company',
          evaluatedAt: '2026-09-18T00:00:00.000Z',
        },
      },
      notes: null,
      createdAt: new Date('2026-09-18T10:00:00.000Z'),
      updatedAt: new Date('2026-09-18T10:00:00.000Z'),
    };

    render(
      <OutcomesView
        initialOutcomes={[singleOutcome]}
        initialAccuracy={makeAccuracy({
          sampleSize: 1,
          sampleState: 'single',
          matches: 1,
          hitRatePercent: null,
          timeline: [
            {
              outcomeId: 'out-1',
              index: 1,
              date: new Date('2026-09-18T00:00:00.000Z'),
              topicIds: ['system-design'],
              standingVerdict: 'PASS',
              passed: true,
              matched: true,
              errorKind: 'match',
              cumulativeTotal: 1,
              cumulativeMatches: 1,
              cumulativeAccuracyPercent: null,
            },
          ],
          byTopic: [
            {
              topicId: 'system-design',
              topicTitle: 'System design',
              sampleSize: 1,
              matches: 1,
              falsePasses: 0,
              falseNotReadies: 0,
              hitRatePercent: null,
            },
          ],
        })}
        standingVerdicts={[
          makeVerdict('system-design', 'System design', 'PASS'),
        ]}
      />,
    );

    const summary = screen.getByRole('region', {
      name: 'Prediction accuracy summary',
    });
    expect(within(summary).getByText('1 of 1 matched')).toBeInTheDocument();
    expect(
      within(summary).getByText('Too early for hit rate · n = 1'),
    ).toBeInTheDocument();
    expect(screen.getByText('Too early (n = 1)')).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it('submits outcome via POST /api/outcomes and updates list and summary', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        outcome: {
          id: 'out-1',
          userId: 'user-1',
          topicIds: ['postgres'],
          date: '2026-09-20T00:00:00.000Z',
          passed: false,
          standingVerdict: 'NOT_READY',
          topicVerdicts: {
            postgres: {
              status: 'NOT_READY',
              blockingReason: 'Gap',
              namedBarTitle: 'Senior postgres loop',
              evaluatedAt: '2026-09-20T12:00:00.000Z',
            },
          },
          notes: 'Missed vacuum tuning',
          createdAt: '2026-09-20T12:00:00.000Z',
          updatedAt: '2026-09-20T12:00:00.000Z',
        },
        outcomes: [
          {
            id: 'out-1',
            userId: 'user-1',
            topicIds: ['postgres'],
            date: '2026-09-20T00:00:00.000Z',
            passed: false,
            standingVerdict: 'NOT_READY',
            topicVerdicts: {
              postgres: {
                status: 'NOT_READY',
                blockingReason: 'Gap',
                namedBarTitle: 'Senior postgres loop',
                evaluatedAt: '2026-09-20T12:00:00.000Z',
              },
            },
            notes: 'Missed vacuum tuning',
            createdAt: '2026-09-20T12:00:00.000Z',
            updatedAt: '2026-09-20T12:00:00.000Z',
          },
        ],
        accuracy: makeAccuracy({
          sampleSize: 1,
          sampleState: 'single',
          matches: 1,
          hitRatePercent: null,
          timeline: [
            {
              outcomeId: 'out-1',
              index: 1,
              date: '2026-09-20T00:00:00.000Z' as unknown as Date,
              topicIds: ['postgres'],
              standingVerdict: 'NOT_READY',
              passed: false,
              matched: true,
              errorKind: 'match',
              cumulativeTotal: 1,
              cumulativeMatches: 1,
              cumulativeAccuracyPercent: null,
            },
          ],
          byTopic: [
            {
              topicId: 'postgres',
              topicTitle: 'Postgres',
              sampleSize: 1,
              matches: 1,
              falsePasses: 0,
              falseNotReadies: 0,
              hitRatePercent: null,
            },
          ],
        }),
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <OutcomesView
        initialOutcomes={[]}
        initialAccuracy={makeAccuracy()}
        standingVerdicts={[makeVerdict('postgres', 'Postgres', 'NOT_READY')]}
      />,
    );

    await user.click(screen.getByRole('checkbox', { name: /Postgres/i }));
    await user.click(screen.getByRole('radio', { name: 'Did not pass' }));
    await user.type(
      screen.getByLabelText('What went wrong (optional)'),
      'Missed vacuum tuning',
    );
    await user.click(screen.getByRole('button', { name: 'Record outcome' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(
      screen.getByRole('status', { name: 'Outcome recorded confirmation' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Missed vacuum tuning')).toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it('renders error alert and retry link when error is true', () => {
    render(
      <OutcomesView
        initialOutcomes={[]}
        initialAccuracy={makeAccuracy()}
        standingVerdicts={[]}
        error={true}
      />,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByText('Real interview outcomes are unavailable.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retry' })).toHaveAttribute(
      'href',
      '/outcomes',
    );
  });
});
