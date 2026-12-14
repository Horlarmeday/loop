import { beforeEach, describe, expect, it, vi } from 'vitest';

const getCurrentUserMock = vi.fn();
const queryReportFeedbackMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => getCurrentUserMock(),
}));

vi.mock('@/lib/report', async () => {
  const { parseFeedbackSearchParams } = await vi.importActual<
    typeof import('@/lib/report/feedback-schema')
  >('@/lib/report/feedback-schema');
  return {
    parseFeedbackSearchParams,
    queryReportFeedback: (...args: unknown[]) =>
      queryReportFeedbackMock(...args),
  };
});

const { GET } = await import('./route');

describe('GET /api/reports/feedback (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentUserMock.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
    });
  });

  it('returns 401 when unauthenticated', async () => {
    getCurrentUserMock.mockResolvedValue(null);

    const res = await GET(new Request('http://localhost/api/reports/feedback'));
    expect(res.status).toBe(401);
  });

  it('returns 400 on invalid query parameters', async () => {
    const res = await GET(
      new Request('http://localhost/api/reports/feedback?verdict=invalid'),
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid feedback query parameters');
    expect(queryReportFeedbackMock).not.toHaveBeenCalled();
  });

  it('defaults to verdict=rated and forwards default parameters', async () => {
    const mockResult = {
      summary: {
        totalReports: 2,
        ratedCount: 1,
        agreeCount: 0,
        disagreeCount: 1,
        unratedCount: 1,
        withNotesCount: 1,
        disagreementRatePercent: null,
      },
      items: [],
    };
    queryReportFeedbackMock.mockResolvedValue(mockResult);

    const res = await GET(new Request('http://localhost/api/reports/feedback'));

    expect(res.status).toBe(200);
    expect(queryReportFeedbackMock).toHaveBeenCalledWith({
      userId: 'user-1',
      verdict: 'rated',
      topicId: undefined,
      hasNote: false,
      includeTranscript: false,
      limit: 50,
    });
    expect(await res.json()).toEqual(mockResult);
  });

  it('forwards disagree, topic, hasNote, includeTranscript, and limit filters', async () => {
    queryReportFeedbackMock.mockResolvedValue({
      summary: {
        totalReports: 1,
        ratedCount: 1,
        agreeCount: 0,
        disagreeCount: 1,
        unratedCount: 0,
        withNotesCount: 1,
        disagreementRatePercent: null,
      },
      items: [{ reportId: 'rep-1' }],
    });

    const res = await GET(
      new Request(
        'http://localhost/api/reports/feedback?verdict=disagree&topic=system-design&hasNote=true&includeTranscript=true&limit=20',
      ),
    );

    expect(res.status).toBe(200);
    expect(queryReportFeedbackMock).toHaveBeenCalledWith({
      userId: 'user-1',
      verdict: 'disagree',
      topicId: 'system-design',
      hasNote: true,
      includeTranscript: true,
      limit: 20,
    });
  });

  it('masks unexpected errors with generic 500', async () => {
    queryReportFeedbackMock.mockRejectedValue(
      new Error('Connection refused: secret_dsn'),
    );

    const res = await GET(new Request('http://localhost/api/reports/feedback'));

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Internal server error');
    expect(JSON.stringify(body)).not.toContain('secret_dsn');
  });
});
