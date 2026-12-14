import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { HistorySessionItem } from '@/lib/dashboard/types';

const mockUser = {
  id: 'user-1',
  email: 'test@loop.local',
  name: 'Test User',
  activeTopics: ['system-design', 'backend-rest-apis'],
};

const getInterviewHistoryDataMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockImplementation(async () => mockUser),
}));

vi.mock('@/lib/dashboard', () => ({
  getInterviewHistoryData: (...args: unknown[]) =>
    getInterviewHistoryDataMock(...args),
}));

const { default: HistoryPage } = await import('./page');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('HistoryPage', () => {
  it('renders empty state when user has no sessions', async () => {
    getInterviewHistoryDataMock.mockResolvedValue([]);

    const jsx = await HistoryPage();
    render(jsx);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'No interviews recorded',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/History begins after a session is created/),
    ).toBeInTheDocument();
    expect(screen.getByText('The list is empty.')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Start interview' }),
    ).toHaveAttribute('href', '/start-interview');
    expect(
      screen.getByRole('link', { name: 'Evaluator feedback' }),
    ).toHaveAttribute('href', '/feedback');
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('renders list of sessions with mixed classes and excluded markers', async () => {
    const mockSessions: HistorySessionItem[] = [
      {
        id: 's-normal',
        topicId: 'system-design',
        topicTitle: 'System design',
        questionPrompt: 'Notification delivery',
        dateLabel: 'Today',
        durationMinutes: 42,
        sessionClass: 'normal',
        score: 6.4,
        scoreLabel: '6.4',
        hasReport: true,
      },
      {
        id: 's-practice',
        topicId: 'backend-rest-apis',
        topicTitle: 'Backend & REST APIs',
        questionPrompt: 'Idempotent payments',
        dateLabel: 'Yesterday',
        durationMinutes: 27,
        sessionClass: 'practice',
        score: 5.5,
        scoreLabel: 'Excluded',
        hasReport: true,
      },
      {
        id: 's-partial',
        topicId: 'node-js',
        topicTitle: 'Node.js',
        questionPrompt: 'Streaming file processing',
        dateLabel: '12 Sep',
        durationMinutes: 18,
        sessionClass: 'partial',
        resumable: true,
        score: null,
        scoreLabel: 'Excluded',
        hasReport: false,
      },
    ];

    getInterviewHistoryDataMock.mockResolvedValue(mockSessions);

    const jsx = await HistoryPage();
    render(jsx);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Measured and excluded sessions',
      }),
    ).toBeInTheDocument();

    // Normal session
    expect(screen.getByText('Notification delivery')).toBeInTheDocument();
    expect(screen.getByText('Today · 42 min')).toBeInTheDocument();
    expect(screen.getByText('Normal')).toBeInTheDocument();
    expect(screen.getByText('6.4')).toBeInTheDocument();

    // Practice session
    expect(screen.getByText('Idempotent payments')).toBeInTheDocument();
    expect(screen.getByText('Yesterday · 27 min')).toBeInTheDocument();
    expect(screen.getByText('Practice')).toBeInTheDocument();

    // Partial session with Resume indicator
    expect(screen.getByText('Streaming file processing')).toBeInTheDocument();
    expect(screen.getByText('12 Sep · 18 min')).toBeInTheDocument();
    expect(screen.getByText('Partial')).toBeInTheDocument();
    expect(screen.getByText('Resume')).toBeInTheDocument();

    // Excluded scores (practice and partial both display Excluded)
    expect(screen.getAllByText('Excluded')).toHaveLength(2);

    // Links to sessions
    const links = screen.getAllByRole('listitem');
    expect(links[0]).toHaveAttribute('href', '/interview/s-normal/report');
    expect(links[1]).toHaveAttribute('href', '/interview/s-practice/report');
    expect(links[2]).toHaveAttribute('href', '/interview/s-partial');

    // Dimension footnote
    expect(
      screen.getByText(
        /Scores use the evaluator’s four dimensions: correctness, depth, tradeoffs and communication/,
      ),
    ).toBeInTheDocument();
  });

  it('renders error banner when loading history data fails', async () => {
    getInterviewHistoryDataMock.mockRejectedValue(new Error('DB failure'));

    const jsx = await HistoryPage();
    render(jsx);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByText('Interview history is unavailable.'),
    ).toBeInTheDocument();
  });
});
