import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TEXT_ABANDONMENT_WINDOW_MS,
  VOICE_ABANDONMENT_WINDOW_MS,
} from './abandonment';

const sessionFindManyMock = vi.fn();
const sessionUpdateMock = vi.fn();
const enqueueReportJobMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    session: {
      findMany: sessionFindManyMock,
      update: sessionUpdateMock,
    },
    $transaction: vi.fn(
      async <T>(
        cb: (tx: {
          session: { update: typeof sessionUpdateMock };
        }) => Promise<T>,
      ): Promise<T> => {
        return cb({
          session: {
            update: sessionUpdateMock,
          },
        });
      },
    ),
  },
}));

vi.mock('@/lib/evaluator/jobs', () => ({
  enqueueReportJob: enqueueReportJobMock,
}));

const { sweepAbandonedSessions } = await import('./sweep');

describe('sweepAbandonedSessions (Tier-1)', () => {
  const now = new Date('2026-09-16T12:00:00.000Z');

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    sessionUpdateMock.mockResolvedValue({});
    enqueueReportJobMock.mockResolvedValue({});
  });

  it('marks text session idle > 30min as ABANDONED and not resumable', async () => {
    const idleTime = new Date(
      now.getTime() - TEXT_ABANDONMENT_WINDOW_MS - 1000,
    );
    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-text-1',
        userId: 'user-1',
        status: 'ACTIVE',
        mode: 'TEXT',
        transportLostAt: null,
        state: null,
        messages: [
          {
            role: 'USER',
            content: 'Hello, this is a short response.',
            createdAt: idleTime,
          },
        ],
      },
    ]);

    const result = await sweepAbandonedSessions();

    expect(result.sweptCount).toBe(1);
    expect(result.evaluatedCount).toBe(0);
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'sess-text-1' },
      data: {
        status: 'ABANDONED',
        endedAt: now,
        resumable: false,
      },
    });
    expect(enqueueReportJobMock).not.toHaveBeenCalled();
  });

  it('marks voice session with transportLostAt > 3min as ABANDONED and resumable', async () => {
    const transportLostTime = new Date(
      now.getTime() - VOICE_ABANDONMENT_WINDOW_MS - 5000,
    );
    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-voice-1',
        userId: 'user-2',
        status: 'ACTIVE',
        mode: 'VOICE',
        transportLostAt: transportLostTime,
        state: null,
        messages: [],
      },
    ]);

    const result = await sweepAbandonedSessions();

    expect(result.sweptCount).toBe(1);
    expect(result.evaluatedCount).toBe(0);
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'sess-voice-1' },
      data: {
        status: 'ABANDONED',
        endedAt: now,
        resumable: true,
      },
    });
    expect(enqueueReportJobMock).not.toHaveBeenCalled();
  });

  it('does not sweep voice session with transportLostAt < 3min (still in grace window)', async () => {
    const recentDisconnect = new Date(
      now.getTime() - VOICE_ABANDONMENT_WINDOW_MS + 10000,
    );
    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-voice-2',
        userId: 'user-2',
        status: 'ACTIVE',
        mode: 'VOICE',
        transportLostAt: recentDisconnect,
        state: null,
        messages: [],
      },
    ]);

    const result = await sweepAbandonedSessions();

    expect(result.sweptCount).toBe(0);
    expect(sessionUpdateMock).not.toHaveBeenCalled();
  });

  it('enqueues ReportJob if substantive answer count >= 3', async () => {
    const longAnswer =
      'This is a comprehensive response that has well over fifty characters to count as substantive reasoning.';
    const idleTime = new Date(
      now.getTime() - TEXT_ABANDONMENT_WINDOW_MS - 5000,
    );

    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-eval-1',
        userId: 'user-3',
        status: 'ACTIVE',
        mode: 'TEXT',
        transportLostAt: null,
        state: { answerCount: 3 },
        messages: [
          { role: 'USER', content: longAnswer, createdAt: idleTime },
          { role: 'USER', content: longAnswer, createdAt: idleTime },
          { role: 'USER', content: longAnswer, createdAt: idleTime },
        ],
      },
    ]);

    const result = await sweepAbandonedSessions();

    expect(result.sweptCount).toBe(1);
    expect(result.evaluatedCount).toBe(1);
    expect(enqueueReportJobMock).toHaveBeenCalledWith('sess-eval-1', 'user-3');
  });

  it('does not enqueue ReportJob if substantive answers < 3', async () => {
    const shortAnswer = 'Yes.';
    const idleTime = new Date(
      now.getTime() - TEXT_ABANDONMENT_WINDOW_MS - 5000,
    );

    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-eval-2',
        userId: 'user-3',
        status: 'ACTIVE',
        mode: 'TEXT',
        transportLostAt: null,
        state: { answerCount: 3 }, // 3 transitions, but all one-word replies
        messages: [
          { role: 'USER', content: shortAnswer, createdAt: idleTime },
          { role: 'USER', content: shortAnswer, createdAt: idleTime },
          { role: 'USER', content: shortAnswer, createdAt: idleTime },
        ],
      },
    ]);

    const result = await sweepAbandonedSessions();

    expect(result.sweptCount).toBe(1);
    expect(result.evaluatedCount).toBe(0);
    expect(enqueueReportJobMock).not.toHaveBeenCalled();
  });

  it('respects AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();

    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-abort',
        userId: 'user-4',
        status: 'ACTIVE',
        mode: 'TEXT',
        transportLostAt: null,
        state: null,
        messages: [],
      },
    ]);

    const result = await sweepAbandonedSessions({ signal: controller.signal });

    expect(result.sweptCount).toBe(0);
    expect(sessionUpdateMock).not.toHaveBeenCalled();
  });

  it('catches and isolates per-session errors without throwing', async () => {
    const idleTime = new Date(
      now.getTime() - TEXT_ABANDONMENT_WINDOW_MS - 5000,
    );
    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-err',
        userId: 'user-5',
        status: 'ACTIVE',
        mode: 'TEXT',
        transportLostAt: null,
        state: null,
        messages: [{ role: 'USER', content: 'test', createdAt: idleTime }],
      },
    ]);

    sessionUpdateMock.mockRejectedValueOnce(new Error('DB failure'));

    const result = await sweepAbandonedSessions();

    expect(result.sweptCount).toBe(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('sess-err: DB failure');
  });

  it('recovers voice session and clears transportLostAt if messages were recorded after transport loss', async () => {
    const lostTime = new Date(
      now.getTime() - VOICE_ABANDONMENT_WINDOW_MS - 5000,
    );
    const spokenTime = new Date(lostTime.getTime() + 2000); // 2 seconds after transport loss

    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-recovered',
        userId: 'user-voice',
        status: 'ACTIVE',
        mode: 'VOICE',
        transportLostAt: lostTime,
        state: null,
        messages: [
          { role: 'USER', content: 'Still here!', createdAt: spokenTime },
        ],
      },
    ]);

    const result = await sweepAbandonedSessions();

    expect(result.sweptCount).toBe(0);
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'sess-recovered' },
      data: { transportLostAt: null },
    });
  });

  it('transitions state machine with ABANDON event when session.state is present', async () => {
    const lostTime = new Date(
      now.getTime() - VOICE_ABANDONMENT_WINDOW_MS - 1000,
    );
    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-state-abandon',
        userId: 'user-voice',
        status: 'ACTIVE',
        mode: 'VOICE',
        transportLostAt: lostTime,
        state: {
          config: {
            topic: 'system-design',
            style: 'tough',
            length: 'standard',
            turnCap: 5,
            probeBudget: 2,
            practice: false,
            baseline: false,
            difficulty: 3,
          },
          phase: 'ASKING',
          turnCount: 1,
          probesCount: 0,
          questionIndex: 0,
          askedQuestionIds: ['q1'],
          currentQuestion: { id: 'q1', conceptId: 'c1', prompt: 'test' },
          isCompleted: false,
        },
        messages: [{ role: 'USER', content: 'test', createdAt: lostTime }],
      },
    ]);

    const result = await sweepAbandonedSessions();

    expect(result.sweptCount).toBe(1);
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'sess-state-abandon' },
      data: expect.objectContaining({
        status: 'ABANDONED',
        resumable: true,
        state: expect.objectContaining({
          phase: 'SCORING',
          isCompleted: true,
          completionReason: 'ABANDONED',
        }),
      }),
    });
  });

  it('marks abandoned LESSON session as ABANDONED without calling enqueueReportJob or parsing interview state', async () => {
    const longAnswer =
      'This is a comprehensive response that has well over fifty characters to count as substantive reasoning.';
    const idleTime = new Date(
      now.getTime() - TEXT_ABANDONMENT_WINDOW_MS - 5000,
    );

    sessionFindManyMock.mockResolvedValue([
      {
        id: 'sess-lesson-1',
        userId: 'user-3',
        type: 'LESSON',
        status: 'ACTIVE',
        mode: 'TEXT',
        transportLostAt: null,
        state: { phase: 'EXPLAINING', turnCount: 7 },
        messages: [
          { role: 'USER', content: longAnswer, createdAt: idleTime },
          { role: 'USER', content: longAnswer, createdAt: idleTime },
          { role: 'USER', content: longAnswer, createdAt: idleTime },
        ],
      },
    ]);

    const result = await sweepAbandonedSessions();

    expect(result.sweptCount).toBe(1);
    expect(result.evaluatedCount).toBe(0);
    expect(result.errors).toEqual([]);
    expect(enqueueReportJobMock).not.toHaveBeenCalled();
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'sess-lesson-1' },
      data: {
        status: 'ABANDONED',
        endedAt: now,
        resumable: false,
      },
    });
  });
});
