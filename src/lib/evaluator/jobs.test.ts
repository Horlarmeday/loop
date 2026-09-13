import { beforeEach, describe, expect, it, vi } from 'vitest';

const reportJobFindUniqueMock = vi.fn();
const reportJobFindManyMock = vi.fn();
const reportJobUpsertMock = vi.fn();
const reportJobUpdateMock = vi.fn();
const reportJobUpdateManyMock = vi.fn();
const reportFindUniqueMock = vi.fn();
const sessionFindUniqueMock = vi.fn();
const evaluateSessionMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    reportJob: {
      findUnique: reportJobFindUniqueMock,
      findMany: reportJobFindManyMock,
      upsert: reportJobUpsertMock,
      update: reportJobUpdateMock,
      updateMany: reportJobUpdateManyMock,
    },
    report: {
      findUnique: reportFindUniqueMock,
    },
    session: {
      findUnique: sessionFindUniqueMock,
    },
  },
}));

vi.mock('./evaluator', () => ({
  evaluateSession: evaluateSessionMock,
}));

const { enqueueReportJob, processReportJob, sweepReportJobs } =
  await import('./jobs');

describe('ReportJob Runner & Cron Sweep (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    reportFindUniqueMock.mockResolvedValue(null);
    sessionFindUniqueMock.mockResolvedValue({ id: 'sess-1', userId: 'user-1' });
    reportJobUpdateManyMock.mockResolvedValue({ count: 1 });
  });

  describe('enqueueReportJob', () => {
    it('creates a PENDING job with resolved userId when no existing job is found', async () => {
      reportJobFindUniqueMock.mockResolvedValue(null);
      reportJobUpsertMock.mockResolvedValue({
        id: 'job-1',
        sessionId: 'sess-1',
        userId: 'user-1',
        status: 'PENDING',
        attempts: 0,
      });

      const job = await enqueueReportJob('sess-1');

      expect(job.status).toBe('PENDING');
      expect(sessionFindUniqueMock).toHaveBeenCalledWith({
        where: { id: 'sess-1' },
        select: { userId: true },
      });
      expect(reportJobUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { sessionId: 'sess-1' },
          create: expect.objectContaining({
            sessionId: 'sess-1',
            userId: 'user-1',
            status: 'PENDING',
          }),
        }),
      );
    });

    it('uses provided userId without querying session', async () => {
      reportJobFindUniqueMock.mockResolvedValue(null);
      reportJobUpsertMock.mockResolvedValue({
        id: 'job-1',
        sessionId: 'sess-1',
        userId: 'user-provided',
        status: 'PENDING',
        attempts: 0,
      });

      await enqueueReportJob('sess-1', 'user-provided');

      expect(sessionFindUniqueMock).not.toHaveBeenCalled();
      expect(reportJobUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            userId: 'user-provided',
          }),
        }),
      );
    });

    it('returns existing job without modifying if already COMPLETED, PROCESSING, or PENDING', async () => {
      reportJobFindUniqueMock.mockResolvedValue({
        id: 'job-1',
        sessionId: 'sess-1',
        status: 'PROCESSING',
      });

      const job = await enqueueReportJob('sess-1');

      expect(job.status).toBe('PROCESSING');
      expect(reportJobUpsertMock).not.toHaveBeenCalled();
    });
  });

  describe('processReportJob', () => {
    it('acquires lock atomically, executes evaluator, and completes job', async () => {
      const activeJob = {
        id: 'job-1',
        sessionId: 'sess-1',
        status: 'PROCESSING',
        attempts: 1,
      };

      reportJobUpdateManyMock.mockResolvedValue({ count: 1 });
      reportJobFindUniqueMock.mockResolvedValue(activeJob);
      evaluateSessionMock.mockResolvedValue({});
      reportJobUpdateMock.mockResolvedValue({
        ...activeJob,
        status: 'COMPLETED',
      });

      const result = await processReportJob('job-1');

      expect(reportJobUpdateManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'job-1',
          }),
          data: expect.objectContaining({
            status: 'PROCESSING',
            attempts: { increment: 1 },
          }),
        }),
      );
      expect(evaluateSessionMock).toHaveBeenCalledWith(
        expect.objectContaining({ sessionId: 'sess-1' }),
      );
      expect(reportJobUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'job-1' },
          data: expect.objectContaining({
            status: 'COMPLETED',
            lockedAt: null,
          }),
        }),
      );
      expect(result?.status).toBe('COMPLETED');
    });

    it('returns existing job immediately without evaluating if lock acquisition fails (count = 0)', async () => {
      reportJobUpdateManyMock.mockResolvedValue({ count: 0 });
      reportJobFindUniqueMock.mockResolvedValue({
        id: 'job-1',
        sessionId: 'sess-1',
        status: 'PROCESSING',
      });

      const result = await processReportJob('job-1');

      expect(result?.status).toBe('PROCESSING');
      expect(evaluateSessionMock).not.toHaveBeenCalled();
      expect(reportJobUpdateMock).not.toHaveBeenCalled();
    });

    it('resets to PENDING on transient error when attempts < MAX_JOB_ATTEMPTS', async () => {
      const activeJob = {
        id: 'job-1',
        sessionId: 'sess-1',
        status: 'PROCESSING',
        attempts: 1,
      };

      reportJobUpdateManyMock.mockResolvedValue({ count: 1 });
      reportJobFindUniqueMock.mockResolvedValue(activeJob);
      evaluateSessionMock.mockRejectedValue(new Error('Network timeout'));
      reportJobUpdateMock.mockResolvedValue({
        ...activeJob,
        status: 'PENDING',
      });

      const result = await processReportJob('job-1');

      expect(result?.status).toBe('PENDING');
      expect(reportJobUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'job-1' },
          data: expect.objectContaining({
            status: 'PENDING',
            lastError: 'Network timeout',
            lockedAt: null,
          }),
        }),
      );
    });

    it('marks FAILED when attempts >= MAX_JOB_ATTEMPTS or on terminal evaluator failure', async () => {
      const activeJob = {
        id: 'job-1',
        sessionId: 'sess-1',
        status: 'PROCESSING',
        attempts: 3,
      };

      reportJobUpdateManyMock.mockResolvedValue({ count: 1 });
      reportJobFindUniqueMock.mockResolvedValue(activeJob);
      evaluateSessionMock.mockRejectedValue(
        new Error('Evaluator failed after 1 retry: schema error'),
      );
      reportJobUpdateMock.mockResolvedValue({ ...activeJob, status: 'FAILED' });

      const result = await processReportJob('job-1');

      expect(result?.status).toBe('FAILED');
      expect(reportJobUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'job-1' },
          data: expect.objectContaining({
            status: 'FAILED',
            lastError: expect.stringContaining(
              'Evaluator failed after 1 retry',
            ),
            lockedAt: null,
          }),
        }),
      );
    });

    it('marks COMPLETED instead of FAILED if Report was created by concurrent worker', async () => {
      const activeJob = {
        id: 'job-1',
        sessionId: 'sess-1',
        status: 'PROCESSING',
        attempts: 1,
      };

      reportJobUpdateManyMock.mockResolvedValue({ count: 1 });
      reportJobFindUniqueMock.mockResolvedValue(activeJob);
      evaluateSessionMock.mockRejectedValue(
        new Error('Unique constraint violation'),
      );
      reportFindUniqueMock.mockResolvedValue({ id: 'rep-existing' });
      reportJobUpdateMock.mockResolvedValue({
        ...activeJob,
        status: 'COMPLETED',
      });

      const result = await processReportJob('job-1');

      expect(result?.status).toBe('COMPLETED');
      expect(reportJobUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'job-1' },
          data: expect.objectContaining({
            status: 'COMPLETED',
            lockedAt: null,
          }),
        }),
      );
    });
  });

  describe('sweepReportJobs', () => {
    it('sweeps candidate jobs and transitions expired poison-pill jobs to FAILED', async () => {
      const pendingJob = {
        id: 'job-p',
        sessionId: 'sess-p',
        status: 'PENDING',
      };
      const expiredJob = {
        id: 'job-e',
        sessionId: 'sess-e',
        status: 'PROCESSING',
        lockedAt: new Date(0),
      };

      reportJobFindManyMock.mockResolvedValue([pendingJob, expiredJob]);
      reportJobUpdateManyMock.mockResolvedValue({ count: 1 });
      reportJobFindUniqueMock
        .mockResolvedValueOnce(pendingJob)
        .mockResolvedValueOnce(expiredJob);
      reportJobUpdateMock.mockResolvedValue({ status: 'COMPLETED' });
      evaluateSessionMock.mockResolvedValue({});

      const sweepResult = await sweepReportJobs({
        lockTimeoutMs: 60000,
        batchSize: 2,
      });

      expect(sweepResult.sweptCount).toBe(2);
      expect(sweepResult.completedCount).toBe(2);
      expect(sweepResult.failedCount).toBe(0);

      // Verify expired poison-pill cleanup call
      expect(reportJobUpdateManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: 'PROCESSING',
            attempts: { gte: 3 },
          }),
          data: expect.objectContaining({
            status: 'FAILED',
          }),
        }),
      );

      // Verify query limits to attempts < 3
      expect(reportJobFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            attempts: { lt: 3 },
          }),
          take: 2,
        }),
      );
    });
  });
});
