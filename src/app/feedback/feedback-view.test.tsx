import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  ReportFeedbackRecord,
  ReportFeedbackSet,
  ReportFeedbackSummary,
} from '@/lib/report/types';
import { FeedbackView } from './feedback-view';

const FORBIDDEN_WORDS = [
  /\bgreat job\b/i,
  /\bcongratulations\b/i,
  /\bwell done\b/i,
  /\bawesome\b/i,
  /\bcelebrat/i,
  /!/,
];

function expectNothingForbidden() {
  const text = document.body.textContent ?? '';
  for (const pattern of FORBIDDEN_WORDS) {
    expect(text).not.toMatch(pattern);
  }
}

function makeSummary(
  overrides: Partial<ReportFeedbackSummary> = {},
): ReportFeedbackSummary {
  return {
    totalReports: 4,
    ratedCount: 3,
    agreeCount: 1,
    disagreeCount: 2,
    unratedCount: 1,
    withNotesCount: 2,
    disagreementRatePercent: 67,
    ...overrides,
  };
}

function makeItem(
  overrides: Partial<ReportFeedbackRecord> = {},
): ReportFeedbackRecord {
  return {
    reportId: 'rep-1',
    sessionId: 'sess-1',
    topicId: 'system-design',
    topicTitle: 'System design',
    sessionClass: 'normal',
    overallScore: 6,
    dimensionScores: {
      correctness: 7,
      depth: 5,
      tradeoffs: 6,
      communication: 6,
    },
    takeaway: 'Did not compute QPS bounds.',
    gapsCount: 1,
    strengthsCount: 1,
    gaps: [],
    strengths: [],
    feedbackVerdict: false,
    feedbackNote: 'I computed QPS in turn 3 before probing.',
    sessionStartedAt: '2026-12-14T08:30:00.000Z',
    reportCreatedAt: '2026-12-14T09:00:00.000Z',
    feedbackUpdatedAt: '2026-12-14T09:05:00.000Z',
    dateLabel: 'Today',
    ...overrides,
  };
}

describe('FeedbackView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders 4-cell telemetry strip with honest small-sample labels at n=0 and n=1', () => {
    const { rerender } = render(
      <FeedbackView
        initialData={{
          summary: makeSummary({
            totalReports: 2,
            ratedCount: 0,
            agreeCount: 0,
            disagreeCount: 0,
            unratedCount: 2,
            withNotesCount: 0,
            disagreementRatePercent: null,
          }),
          items: [],
        }}
        initialFilters={{ verdict: 'rated', topic: '', hasNote: false }}
      />,
    );

    expect(screen.getByText('0 / 2')).toBeInTheDocument();
    expect(screen.getByText('Not yet measured')).toBeInTheDocument();
    expect(
      screen.getByText('No rated reports match this filter.'),
    ).toBeInTheDocument();
    expectNothingForbidden();

    rerender(
      <FeedbackView
        key="n1"
        initialData={{
          summary: makeSummary({
            totalReports: 2,
            ratedCount: 1,
            agreeCount: 0,
            disagreeCount: 1,
            unratedCount: 1,
            withNotesCount: 1,
            disagreementRatePercent: null,
          }),
          items: [makeItem()],
        }}
        initialFilters={{ verdict: 'rated', topic: '', hasNote: false }}
      />,
    );

    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('Too early for rate · n = 1')).toBeInTheDocument();
    expectNothingForbidden();
  });

  it('displays items with verdict pill, dimensions, takeaway, user note, and report link', () => {
    const data: ReportFeedbackSet = {
      summary: makeSummary(),
      items: [makeItem()],
    };

    render(
      <FeedbackView
        initialData={data}
        initialFilters={{ verdict: 'rated', topic: '', hasNote: false }}
      />,
    );

    expect(screen.getByText('67% of rated')).toBeInTheDocument();
    const listItem = screen.getByRole('listitem');
    expect(within(listItem).getByText('Disagreed')).toBeInTheDocument();
    expect(within(listItem).getByText('System design')).toBeInTheDocument();
    expect(within(listItem).getByText('6 / 10')).toBeInTheDocument();
    expect(
      within(listItem).getByText('C:7 · D:5 · T:6 · M:6'),
    ).toBeInTheDocument();
    expect(
      within(listItem).getByText('Did not compute QPS bounds.'),
    ).toBeInTheDocument();
    expect(
      within(listItem).getByText('I computed QPS in turn 3 before probing.'),
    ).toBeInTheDocument();
    expect(
      within(listItem).getByRole('link', { name: 'Open report →' }),
    ).toHaveAttribute('href', '/interview/sess-1/report');
    expectNothingForbidden();
  });

  it('queries /api/reports/feedback and updates export link when filtering by Disagreed, topic, and Notes only', async () => {
    const user = userEvent.setup();
    const disagreedOnly: ReportFeedbackSet = {
      summary: makeSummary(),
      items: [
        makeItem({
          reportId: 'rep-disagree',
          sessionId: 'sess-disagree',
          feedbackVerdict: false,
          feedbackNote: 'Missed replication nuance.',
        }),
      ],
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => disagreedOnly,
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <FeedbackView
        initialData={{
          summary: makeSummary(),
          items: [
            makeItem({
              reportId: 'rep-agree',
              sessionId: 'sess-agree',
              feedbackVerdict: true,
              feedbackNote: null,
              takeaway: 'Strong load balancer breakdown.',
            }),
          ],
        }}
        initialFilters={{ verdict: 'rated', topic: '', hasNote: false }}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Disagreed/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/reports/feedback?verdict=disagree',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      expect(
        screen.getByText('Missed replication nuance.'),
      ).toBeInTheDocument();
    });

    const exportLink = screen.getByRole('link', {
      name: 'Export JSON (with transcripts)',
    });
    expect(exportLink).toHaveAttribute(
      'href',
      '/api/reports/feedback?verdict=disagree&includeTranscript=true',
    );

    await user.selectOptions(screen.getByLabelText('Topic'), 'system-design');
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        '/api/reports/feedback?verdict=disagree&topic=system-design',
        expect.any(Object),
      );
    });

    await user.click(screen.getByLabelText('Notes only'));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        '/api/reports/feedback?verdict=disagree&topic=system-design&hasNote=true',
        expect.any(Object),
      );
    });

    expect(exportLink).toHaveAttribute(
      'href',
      '/api/reports/feedback?verdict=disagree&topic=system-design&hasNote=true&includeTranscript=true',
    );
  });

  it('renders error alert when initial SSR load fails or filter request fails', async () => {
    const user = userEvent.setup();
    render(
      <FeedbackView
        initialData={{
          summary: makeSummary({
            totalReports: 0,
            ratedCount: 0,
            agreeCount: 0,
            disagreeCount: 0,
            unratedCount: 0,
            withNotesCount: 0,
            disagreementRatePercent: null,
          }),
          items: [],
        }}
        initialFilters={{ verdict: 'rated', topic: '', hasNote: false }}
        error={true}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Evaluator feedback is unavailable.',
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Failed to query feedback' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <FeedbackView
        initialData={{ summary: makeSummary(), items: [] }}
        initialFilters={{ verdict: 'rated', topic: '', hasNote: false }}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Disagreed/i }));
    await waitFor(() => {
      expect(screen.getByText('Failed to query feedback')).toBeInTheDocument();
    });
  });
});
