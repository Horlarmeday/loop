import { beforeEach, describe, expect, it, vi } from 'vitest';

const sessionFindUniqueMock = vi.fn();
const reportFindUniqueMock = vi.fn();
const reportJobFindUniqueMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi
    .fn()
    .mockResolvedValue({ id: 'user-1', email: 'test@example.com' }),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    session: {
      findUnique: sessionFindUniqueMock,
    },
    report: {
      findUnique: reportFindUniqueMock,
    },
    reportJob: {
      findUnique: reportJobFindUniqueMock,
    },
  },
}));

const { GET } = await import('./route');

describe('GET /api/sessions/[id]/report (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 404 when session does not exist', async () => {
    sessionFindUniqueMock.mockResolvedValue(null);

    const res = await GET(
      new Request('http://localhost/api/sessions/sess-1/report'),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('Session not found');
  });

  it('returns 403 when session belongs to a different user', async () => {
    sessionFindUniqueMock.mockResolvedValue({
      id: 'sess-1',
      userId: 'other-user',
    });

    const res = await GET(
      new Request('http://localhost/api/sessions/sess-1/report'),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Forbidden');
  });

  it('returns COMPLETED and report details when report exists', async () => {
    sessionFindUniqueMock.mockResolvedValue({ id: 'sess-1', userId: 'user-1' });
    reportFindUniqueMock.mockResolvedValue({
      id: 'rep-1',
      sessionId: 'sess-1',
      overall: 8,
      dimensions: { correctness: 8, depth: 7, tradeoffs: 8, communication: 9 },
      strengths: [{ conceptId: 'cache-invalidation', note: 'Good' }],
      gaps: [],
      modelAnswer: 'Senior answer...',
    });
    reportJobFindUniqueMock.mockResolvedValue({
      id: 'job-1',
      status: 'COMPLETED',
      attempts: 1,
    });

    const res = await GET(
      new Request('http://localhost/api/sessions/sess-1/report'),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('COMPLETED');
    expect(body.report.overall).toBe(8);
    expect(body.job.status).toBe('COMPLETED');
  });

  it('returns job status when report is still processing or failed', async () => {
    sessionFindUniqueMock.mockResolvedValue({ id: 'sess-1', userId: 'user-1' });
    reportFindUniqueMock.mockResolvedValue(null);
    reportJobFindUniqueMock.mockResolvedValue({
      id: 'job-1',
      status: 'PROCESSING',
      attempts: 1,
      lastError: null,
    });

    const res = await GET(
      new Request('http://localhost/api/sessions/sess-1/report'),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('PROCESSING');
    expect(body.report).toBeNull();
    expect(body.job.id).toBe('job-1');
  });

  it('sanitizes lastError when job has FAILED to avoid leaking raw exceptions', async () => {
    sessionFindUniqueMock.mockResolvedValue({ id: 'sess-1', userId: 'user-1' });
    reportFindUniqueMock.mockResolvedValue(null);
    reportJobFindUniqueMock.mockResolvedValue({
      id: 'job-1',
      status: 'FAILED',
      attempts: 3,
      lastError: 'Postgres connection pool exhausted: secret_database_key',
    });

    const res = await GET(
      new Request('http://localhost/api/sessions/sess-1/report'),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('FAILED');
    expect(body.job.lastError).toBe('Evaluation could not be completed');
    expect(JSON.stringify(body)).not.toContain('secret_database_key');
  });

  it('masks unhandled errors with generic 500', async () => {
    sessionFindUniqueMock.mockRejectedValue(
      new Error('FATAL: secret_internal_db_error'),
    );

    const res = await GET(
      new Request('http://localhost/api/sessions/sess-1/report'),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Internal server error');
    expect(JSON.stringify(body)).not.toContain('secret_internal_db_error');
  });
});
