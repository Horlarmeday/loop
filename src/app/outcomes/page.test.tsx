import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { PredictionAccuracySummary } from '@/lib/outcomes/types';
import type { TopicVerdict } from '@/lib/verdict/types';

const mockUser = {
  id: 'user-1',
  email: 'test@loop.local',
  name: 'Test User',
  activeTopics: ['system-design'],
};

const getPredictionAccuracyDataMock = vi.fn();
const getUserVerdictsMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockImplementation(async () => mockUser),
}));

vi.mock('@/lib/outcomes', () => ({
  getPredictionAccuracyData: (...args: unknown[]) =>
    getPredictionAccuracyDataMock(...args),
}));

vi.mock('@/lib/verdict', () => ({
  getUserVerdicts: (...args: unknown[]) => getUserVerdictsMock(...args),
}));

const { default: OutcomesPage } = await import('./page');

const emptyAccuracy: PredictionAccuracySummary = {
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
};

function makeVerdict(topicId: string, topicTitle: string): TopicVerdict {
  return {
    topicId,
    topicTitle,
    namedBar: {
      id: `senior-${topicId}`,
      topicId,
      title: `Senior ${topicTitle} loop`,
      targetLevel: 'senior',
      description: 'Bar',
      expectations: ['Tradeoffs'],
    },
    status: 'NOT_READY',
    blockingReason: 'Unassessed',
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

describe('OutcomesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads outcomes, accuracy, and all-topic verdicts and pre-selects valid ?topic= query param', async () => {
    getPredictionAccuracyDataMock.mockResolvedValue({
      outcomes: [],
      accuracy: emptyAccuracy,
    });
    getUserVerdictsMock.mockResolvedValue([
      makeVerdict('system-design', 'System design'),
      makeVerdict('postgres', 'Postgres'),
    ]);

    const jsx = await OutcomesPage({
      searchParams: Promise.resolve({ topic: 'postgres' }),
    });
    render(jsx);

    expect(getPredictionAccuracyDataMock).toHaveBeenCalledWith('user-1');
    expect(getUserVerdictsMock).toHaveBeenCalledWith('user-1', undefined, {
      includeAllTopics: true,
    });
    expect(screen.getByRole('checkbox', { name: /Postgres/i })).toBeChecked();
  });

  it('renders error banner when loading outcomes fails', async () => {
    getPredictionAccuracyDataMock.mockRejectedValue(new Error('DB failure'));
    getUserVerdictsMock.mockResolvedValue([]);

    const jsx = await OutcomesPage({});
    render(jsx);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByText('Real interview outcomes are unavailable.'),
    ).toBeInTheDocument();
  });
});
