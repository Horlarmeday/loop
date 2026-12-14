import { beforeEach, describe, expect, it, vi } from 'vitest';

const getCurrentUserMock = vi.fn();
const saveReportFeedbackMock = vi.fn();

vi.mock('@/lib/db', () => ({ prisma: {} }));
vi.mock('@/lib/curriculum', () => ({ getAllConcepts: vi.fn() }));

vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => getCurrentUserMock(),
}));

vi.mock('@/lib/report', async () => {
  const { reportFeedbackInputSchema } = await vi.importActual<
    typeof import('@/lib/report/feedback-schema')
  >('@/lib/report/feedback-schema');
  const { ReportFeedbackError } = await vi.importActual<
    typeof import('@/lib/report/feedback')
  >('@/lib/report/feedback');
  return {
    reportFeedbackInputSchema,
    ReportFeedbackError,
    saveReportFeedback: (...args: unknown[]) => saveReportFeedbackMock(...args),
  };
});

const { ReportFeedbackError } = await import('@/lib/report/feedback');
const { PATCH } = await import('./route');

function makePatchRequest(body: unknown, rawBody?: string): Request {
  return new Request('http://localhost/api/sessions/sess-1/report/feedback', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: rawBody ?? JSON.stringify(body),
  });
}

describe('PATCH /api/sessions/[id]/report/feedback (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentUserMock.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
    });
  });

  it('returns 401 when user is unauthenticated', async () => {
    getCurrentUserMock.mockResolvedValue(null);

    const res = await PATCH(makePatchRequest({ verdict: true }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });

    expect(res.status).toBe(401);
  });

  it('returns 400 on malformed JSON', async () => {
    const res = await PATCH(makePatchRequest(null, '{not-json'), {
      params: Promise.resolve({ id: 'sess-1' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid JSON request body');
  });

  it('returns 400 on invalid input (e.g. non-empty note with null verdict)', async () => {
    const res = await PATCH(
      makePatchRequest({ verdict: null, note: 'Explained well' }),
      { params: Promise.resolve({ id: 'sess-1' }) },
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid report feedback input');
    expect(saveReportFeedbackMock).not.toHaveBeenCalled();
  });

  it('maps SESSION_NOT_FOUND and REPORT_NOT_FOUND to 404', async () => {
    saveReportFeedbackMock.mockRejectedValueOnce(
      new ReportFeedbackError('SESSION_NOT_FOUND', 'Session not found'),
    );

    const res1 = await PATCH(makePatchRequest({ verdict: false }), {
      params: Promise.resolve({ id: 'sess-missing' }),
    });
    expect(res1.status).toBe(404);

    saveReportFeedbackMock.mockRejectedValueOnce(
      new ReportFeedbackError(
        'REPORT_NOT_FOUND',
        'Report not found for this session',
      ),
    );
    const res2 = await PATCH(makePatchRequest({ verdict: false }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });
    expect(res2.status).toBe(404);
  });

  it('maps FORBIDDEN to 403', async () => {
    saveReportFeedbackMock.mockRejectedValue(
      new ReportFeedbackError('FORBIDDEN', 'Forbidden'),
    );

    const res = await PATCH(makePatchRequest({ verdict: true }), {
      params: Promise.resolve({ id: 'sess-other' }),
    });

    expect(res.status).toBe(403);
  });

  it('persists thumbs down with optional note and returns 200', async () => {
    saveReportFeedbackMock.mockResolvedValue({
      reportId: 'rep-1',
      sessionId: 'sess-1',
      feedbackVerdict: false,
      feedbackNote: 'Missed my tradeoff discussion.',
      updatedAt: new Date('2026-12-14T10:00:00.000Z'),
    });

    const res = await PATCH(
      makePatchRequest({
        verdict: false,
        note: '  Missed my tradeoff discussion.  ',
      }),
      { params: Promise.resolve({ id: 'sess-1' }) },
    );

    expect(res.status).toBe(200);
    expect(saveReportFeedbackMock).toHaveBeenCalledWith({
      sessionId: 'sess-1',
      userId: 'user-1',
      verdict: false,
      note: 'Missed my tradeoff discussion.',
    });
    const body = await res.json();
    expect(body.feedback).toEqual({
      reportId: 'rep-1',
      sessionId: 'sess-1',
      verdict: false,
      note: 'Missed my tradeoff discussion.',
      updatedAt: '2026-12-14T10:00:00.000Z',
    });
  });

  it('clears feedback when verdict is null', async () => {
    saveReportFeedbackMock.mockResolvedValue({
      reportId: 'rep-1',
      sessionId: 'sess-1',
      feedbackVerdict: null,
      feedbackNote: null,
      updatedAt: new Date('2026-12-14T10:05:00.000Z'),
    });

    const res = await PATCH(makePatchRequest({ verdict: null, note: null }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.feedback.verdict).toBeNull();
    expect(body.feedback.note).toBeNull();
  });

  it('masks unexpected errors with generic 500', async () => {
    saveReportFeedbackMock.mockRejectedValue(
      new Error('FATAL: secret_db_credentials_leaked'),
    );

    const res = await PATCH(makePatchRequest({ verdict: true }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Internal server error');
    expect(JSON.stringify(body)).not.toContain('secret_db_credentials_leaked');
  });
});
