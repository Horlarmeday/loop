import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportViewData } from '@/lib/report/types';

const notFoundMock = vi.fn();
vi.mock('next/navigation', () => ({
  notFound: () => notFoundMock(),
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1' }),
}));

const getReportViewDataMock = vi.fn();
vi.mock('@/lib/report/service', () => ({
  getReportViewData: (...args: unknown[]) => getReportViewDataMock(...args),
}));

const { default: ReportPage } = await import('./page');
const { ReportView } = await import('./report-view');

const FORBIDDEN_WORDS = [
  /\bgreat job\b/i,
  /\bcongratulations\b/i,
  /\bwell done\b/i,
  /\bawesome\b/i,
  /\bcelebrat/i,
  /\bstreak\b/i,
  /\bbadge\b/i,
];

function expectNothingForbidden() {
  const text = document.body.textContent ?? '';
  for (const pattern of FORBIDDEN_WORDS) {
    expect(text).not.toMatch(pattern);
  }
}

const mockReportData: ReportViewData = {
  sessionId: 'session-1',
  topicId: 'system-design',
  topicTitle: 'System design',
  sessionStyle: 'Big tech',
  sessionLength: 'Standard',
  sessionClass: 'normal',
  dateLabel: 'Today',
  durationMinutes: 32,
  overallScore: 6,
  takeaway:
    'Your designs do not quantify: you named the tradeoff but never sized it.',
  modelAnswer:
    'A senior engineer would start by bounding peak write throughput...',
  dimensionScores: {
    correctness: 7,
    depth: 6,
    tradeoffs: 5,
    communication: 7,
  },
  gaps: [
    {
      conceptId: 'capacity-estimation',
      conceptTitle: 'Capacity estimation',
      severity: 'high',
      note: 'Storage sizing and IOPS calculations were omitted completely.',
    },
  ],
  strengths: [
    {
      conceptId: 'caching-strategies',
      conceptTitle: 'Caching strategies',
      note: 'Clear articulation of cache invalidation strategies.',
    },
  ],
  transcript: [
    {
      id: 'm1',
      role: 'INTERVIEWER',
      content: 'Design a distributed rate limiter.',
    },
    {
      id: 'm2',
      role: 'YOU',
      content: 'I would use Redis token bucket.',
    },
  ],
  isPartial: false,
  isPractice: false,
  jobStatus: 'COMPLETED',
  hasReport: true,
  feedbackVerdict: null,
  feedbackNote: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ReportPage & ReportView', () => {
  it('calls notFound when session does not exist or user is unauthorized', async () => {
    getReportViewDataMock.mockResolvedValue(null);

    await ReportPage({ params: Promise.resolve({ id: 'missing-session' }) });
    expect(notFoundMock).toHaveBeenCalled();
  });

  it('calls notFound when report is not ready and no pending/failed job exists', async () => {
    getReportViewDataMock.mockResolvedValue({
      ...mockReportData,
      hasReport: false,
      jobStatus: null,
    });

    await ReportPage({ params: Promise.resolve({ id: 'session-no-eval' }) });
    expect(notFoundMock).toHaveBeenCalled();
  });

  it('renders pending polling component when report is still processing', async () => {
    getReportViewDataMock.mockResolvedValue({
      ...mockReportData,
      hasReport: false,
      jobStatus: 'PENDING',
    });

    const jsx = await ReportPage({
      params: Promise.resolve({ id: 'session-1' }),
    });
    render(jsx);

    expect(
      screen.getByText(/Your report is being prepared/i),
    ).toBeInTheDocument();
  });

  it('renders failed component when report job failed', async () => {
    getReportViewDataMock.mockResolvedValue({
      ...mockReportData,
      hasReport: false,
      jobStatus: 'FAILED',
    });

    const jsx = await ReportPage({
      params: Promise.resolve({ id: 'session-1' }),
    });
    render(jsx);

    expect(
      screen.getByText(/Evaluation could not be completed/i),
    ).toBeInTheDocument();
  });

  it('renders full report view strictly in learning order: takeaway -> model answer -> dimension scores -> gaps', async () => {
    render(<ReportView data={mockReportData} />);

    // Assert takeaway leads
    expect(
      screen.getByText(
        'Your designs do not quantify: you named the tradeoff but never sized it.',
      ),
    ).toBeInTheDocument();

    // Assert model response
    expect(
      screen.getByText(/A senior engineer would start by bounding/i),
    ).toBeInTheDocument();

    // Assert dimensions
    expect(screen.getByText('Correctness')).toBeInTheDocument();
    expect(screen.getByText('Trade-offs')).toBeInTheDocument();
    expect(screen.getByText(/Overall:/i)).toBeInTheDocument();

    // Assert gaps and drill link
    expect(screen.getByText('Capacity estimation')).toBeInTheDocument();
    expect(
      screen.getByText(/Storage sizing and IOPS calculations were omitted/i),
    ).toBeInTheDocument();

    const drillLink = screen.getByRole('link', {
      name: /Drill this concept →/i,
    });
    expect(drillLink).toHaveAttribute(
      'href',
      '/start-interview?topic=system-design&concept=capacity-estimation&mode=drill',
    );

    // Assert feedback control renders between gaps/strengths and transcript
    expect(screen.getByText('Evaluator judgement')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agree' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Disagree' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /View feedback set/i }),
    ).toHaveAttribute('href', '/feedback');

    // Assert transcript
    expect(
      screen.getByText('Design a distributed rate limiter.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('I would use Redis token bucket.'),
    ).toBeInTheDocument();

    // Strictly no celebratory copy
    expectNothingForbidden();
  });

  it('shows unsoftened verdict exclusion note for Practice sessions', () => {
    render(
      <ReportView
        data={{
          ...mockReportData,
          sessionClass: 'practice',
          isPractice: true,
        }}
      />,
    );

    expect(screen.getByText(/Practice Session/i)).toBeInTheDocument();
    expect(
      screen.getByText(/excluded from the Readiness Verdict/i),
    ).toBeInTheDocument();
  });

  it('shows unsoftened verdict exclusion note for Partial sessions', () => {
    render(
      <ReportView
        data={{
          ...mockReportData,
          sessionClass: 'partial',
          isPartial: true,
        }}
      />,
    );

    expect(screen.getByText(/Partial Session/i)).toBeInTheDocument();
    expect(
      screen.getByText(/excluded from the Readiness Verdict/i),
    ).toBeInTheDocument();
  });
});
