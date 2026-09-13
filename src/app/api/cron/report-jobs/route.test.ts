import { beforeEach, describe, expect, it, vi } from 'vitest';

const sweepReportJobsMock = vi.fn();

vi.mock('@/lib/evaluator', () => ({
  sweepReportJobs: sweepReportJobsMock,
}));

const { GET, POST } = await import('./route');

describe('/api/cron/report-jobs (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.CRON_SECRET;
  });

  it('allows execution when CRON_SECRET is not configured (dev mode)', async () => {
    sweepReportJobsMock.mockResolvedValue({
      sweptCount: 2,
      completedCount: 2,
      failedCount: 0,
      errors: [],
    });

    const res = await GET(new Request('http://localhost/api/cron/report-jobs'));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.swept).toBe(2);
    expect(sweepReportJobsMock).toHaveBeenCalled();
  });

  it('rejects with 401 when CRON_SECRET is set and auth header is missing', async () => {
    process.env.CRON_SECRET = 'secret123';

    const res = await GET(new Request('http://localhost/api/cron/report-jobs'));

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
    expect(sweepReportJobsMock).not.toHaveBeenCalled();
  });

  it('accepts valid Bearer CRON_SECRET header on POST request', async () => {
    process.env.CRON_SECRET = 'secret123';
    sweepReportJobsMock.mockResolvedValue({
      sweptCount: 1,
      completedCount: 1,
      failedCount: 0,
      errors: [],
    });

    const res = await POST(
      new Request('http://localhost/api/cron/report-jobs', {
        method: 'POST',
        headers: {
          authorization: 'Bearer secret123',
        },
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.swept).toBe(1);
  });

  it('rejects with 401 in production when CRON_SECRET is not configured', async () => {
    const env = process.env as Record<string, string | undefined>;
    const originalEnv = env.NODE_ENV;
    env.NODE_ENV = 'production';
    try {
      const res = await GET(
        new Request('http://localhost/api/cron/report-jobs'),
      );
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe('Unauthorized');
      expect(sweepReportJobsMock).not.toHaveBeenCalled();
    } finally {
      env.NODE_ENV = originalEnv;
    }
  });

  it('rejects with 401 when Bearer token does not match', async () => {
    process.env.CRON_SECRET = 'secret123';

    const res = await GET(
      new Request('http://localhost/api/cron/report-jobs', {
        headers: {
          authorization: 'Bearer wrong-secret',
        },
      }),
    );

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
    expect(sweepReportJobsMock).not.toHaveBeenCalled();
  });

  it('masks internal error when sweepReportJobs throws', async () => {
    sweepReportJobsMock.mockRejectedValue(
      new Error('database connection pool exhausted: secret_pw'),
    );

    const res = await GET(new Request('http://localhost/api/cron/report-jobs'));

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Failed to execute report job sweep');
    expect(JSON.stringify(body)).not.toContain('secret_pw');
  });
});
