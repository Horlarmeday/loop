import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ReportFeedbackSet } from '@/lib/report/types';

const queryReportFeedbackMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1' }),
}));

vi.mock('@/lib/report', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/report/feedback-schema')
  >('@/lib/report/feedback-schema');
  return {
    FEEDBACK_VERDICT_FILTERS: actual.FEEDBACK_VERDICT_FILTERS,
    FEEDBACK_TOPIC_FILTERS: actual.FEEDBACK_TOPIC_FILTERS,
    queryReportFeedback: (...args: unknown[]) =>
      queryReportFeedbackMock(...args),
  };
});

const { default: FeedbackPage } = await import('./page');

const mockFeedbackSet: ReportFeedbackSet = {
  summary: {
    totalReports: 2,
    ratedCount: 2,
    agreeCount: 1,
    disagreeCount: 1,
    unratedCount: 0,
    withNotesCount: 1,
    disagreementRatePercent: 50,
  },
  items: [],
};

describe('FeedbackPage (SSR)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryReportFeedbackMock.mockResolvedValue(mockFeedbackSet);
  });

  it('parses searchParams and passes validated filters to queryReportFeedback', async () => {
    const jsx = await FeedbackPage({
      searchParams: Promise.resolve({
        verdict: 'disagree',
        topic: 'system-design',
        hasNote: 'true',
      }),
    });
    render(jsx);

    expect(queryReportFeedbackMock).toHaveBeenCalledWith({
      userId: 'user-1',
      verdict: 'disagree',
      topicId: 'system-design',
      hasNote: true,
    });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Evaluator feedback' }),
    ).toBeInTheDocument();
  });

  it('falls back to safe defaults when searchParams are invalid', async () => {
    const jsx = await FeedbackPage({
      searchParams: Promise.resolve({
        verdict: 'bogus',
        topic: 'not-a-topic',
        hasNote: 'nope',
      }),
    });
    render(jsx);

    expect(queryReportFeedbackMock).toHaveBeenCalledWith({
      userId: 'user-1',
      verdict: 'rated',
      topicId: undefined,
      hasNote: false,
    });
  });

  it('renders error alert gracefully when queryReportFeedback rejects', async () => {
    queryReportFeedbackMock.mockRejectedValue(new Error('DB failure'));

    const jsx = await FeedbackPage({});
    render(jsx);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Evaluator feedback is unavailable.',
    );
  });
});
