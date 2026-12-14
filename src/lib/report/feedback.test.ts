import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from './service';

const getAllConceptsMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {},
}));

vi.mock('@/lib/curriculum', () => ({
  getAllConcepts: () => getAllConceptsMock(),
}));

const {
  ReportFeedbackError,
  queryReportFeedback,
  saveReportFeedback,
  summarizeReportFeedback,
} = await import('./feedback');

beforeEach(() => {
  vi.clearAllMocks();
  getAllConceptsMock.mockResolvedValue([
    {
      id: 'capacity-estimation',
      title: 'Capacity estimation',
      summary: 'Sizing',
    },
    {
      id: 'cache-invalidation',
      title: 'Cache invalidation',
      summary: 'Invalidation',
    },
  ]);
});

describe('summarizeReportFeedback', () => {
  it('returns null disagreement rate when fewer than 2 reports are rated', () => {
    expect(summarizeReportFeedback([])).toEqual({
      totalReports: 0,
      ratedCount: 0,
      agreeCount: 0,
      disagreeCount: 0,
      unratedCount: 0,
      withNotesCount: 0,
      disagreementRatePercent: null,
    });

    expect(
      summarizeReportFeedback([
        { feedbackVerdict: false, feedbackNote: 'Missed nuance' },
        { feedbackVerdict: null, feedbackNote: null },
      ]),
    ).toEqual({
      totalReports: 2,
      ratedCount: 1,
      agreeCount: 0,
      disagreeCount: 1,
      unratedCount: 1,
      withNotesCount: 1,
      disagreementRatePercent: null,
    });
  });

  it('calculates disagreement rate once 2 or more reports are rated', () => {
    const summary = summarizeReportFeedback([
      { feedbackVerdict: true, feedbackNote: null },
      { feedbackVerdict: false, feedbackNote: 'Scored too low on depth' },
      { feedbackVerdict: false, feedbackNote: '   ' },
      { feedbackVerdict: null, feedbackNote: null },
    ]);

    expect(summary).toEqual({
      totalReports: 4,
      ratedCount: 3,
      agreeCount: 1,
      disagreeCount: 2,
      unratedCount: 1,
      withNotesCount: 1,
      disagreementRatePercent: 67,
    });
  });
});

describe('saveReportFeedback', () => {
  it('throws SESSION_NOT_FOUND when session does not exist', async () => {
    const mockDb = {
      session: { findUnique: vi.fn().mockResolvedValue(null) },
    };

    await expect(
      saveReportFeedback(
        { sessionId: 's-missing', userId: 'u1', verdict: false },
        mockDb as unknown as DbClient,
      ),
    ).rejects.toMatchObject({
      name: 'ReportFeedbackError',
      code: 'SESSION_NOT_FOUND',
    });
  });

  it('throws FORBIDDEN when session belongs to another user', async () => {
    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue({
          id: 's1',
          userId: 'other-user',
          report: { id: 'r1', feedbackVerdict: null, feedbackNote: null },
        }),
      },
    };

    await expect(
      saveReportFeedback(
        { sessionId: 's1', userId: 'u1', verdict: true },
        mockDb as unknown as DbClient,
      ),
    ).rejects.toBeInstanceOf(ReportFeedbackError);
  });

  it('throws REPORT_NOT_FOUND when session has no report yet', async () => {
    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue({
          id: 's1',
          userId: 'u1',
          report: null,
        }),
      },
    };

    await expect(
      saveReportFeedback(
        { sessionId: 's1', userId: 'u1', verdict: false },
        mockDb as unknown as DbClient,
      ),
    ).rejects.toMatchObject({ code: 'REPORT_NOT_FOUND' });
  });

  it('preserves existing feedbackNote when note is omitted during verdict toggle', async () => {
    const updateMock = vi.fn().mockResolvedValue({
      id: 'r1',
      sessionId: 's1',
      feedbackVerdict: true,
      feedbackNote: 'Existing note',
      updatedAt: new Date('2026-12-14T10:00:00Z'),
    });

    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue({
          id: 's1',
          userId: 'u1',
          report: {
            id: 'r1',
            feedbackVerdict: false,
            feedbackNote: 'Existing note',
          },
        }),
      },
      report: { update: updateMock },
    };

    const result = await saveReportFeedback(
      { sessionId: 's1', userId: 'u1', verdict: true },
      mockDb as unknown as DbClient,
    );

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { feedbackVerdict: true, feedbackNote: 'Existing note' },
      select: {
        id: true,
        sessionId: true,
        feedbackVerdict: true,
        feedbackNote: true,
        updatedAt: true,
      },
    });
    expect(result.feedbackVerdict).toBe(true);
    expect(result.feedbackNote).toBe('Existing note');
  });

  it('clears feedbackNote when verdict is set to null', async () => {
    const updateMock = vi.fn().mockResolvedValue({
      id: 'r1',
      sessionId: 's1',
      feedbackVerdict: null,
      feedbackNote: null,
      updatedAt: new Date('2026-12-14T10:00:00Z'),
    });

    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue({
          id: 's1',
          userId: 'u1',
          report: {
            id: 'r1',
            feedbackVerdict: false,
            feedbackNote: 'Old note',
          },
        }),
      },
      report: { update: updateMock },
    };

    const result = await saveReportFeedback(
      { sessionId: 's1', userId: 'u1', verdict: null },
      mockDb as unknown as DbClient,
    );

    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { feedbackVerdict: null, feedbackNote: null },
      }),
    );
    expect(result.feedbackVerdict).toBeNull();
    expect(result.feedbackNote).toBeNull();
  });
});

describe('queryReportFeedback', () => {
  const sampleRows = [
    {
      id: 'rep-1',
      sessionId: 'sess-1',
      userId: 'u1',
      overall: 6,
      dimensions: { correctness: 7, depth: 5, tradeoffs: 6, communication: 6 },
      strengths: [
        { conceptId: 'cache-invalidation', note: 'Solid TTL analysis.' },
      ],
      gaps: [
        {
          conceptId: 'capacity-estimation',
          severity: 'high',
          note: 'did not compute QPS bounds.',
        },
      ],
      partial: false,
      feedbackVerdict: false,
      feedbackNote: 'I computed QPS in turn 3 before probing.',
      createdAt: new Date('2026-12-14T09:00:00Z'),
      updatedAt: new Date('2026-12-14T09:05:00Z'),
      session: {
        id: 'sess-1',
        status: 'COMPLETED',
        practice: false,
        baseline: false,
        config: { topic: 'system-design' },
        state: {},
        startedAt: new Date('2026-12-14T08:30:00Z'),
        messages: [
          { id: 'm1', role: 'ASSISTANT', content: 'Design a cache layer.' },
          { id: 'm2', role: 'USER', content: 'Peak QPS is 50k.' },
        ],
      },
    },
    {
      id: 'rep-2',
      sessionId: 'sess-2',
      userId: 'u1',
      overall: 8,
      dimensions: { correctness: 8, depth: 8, tradeoffs: 8, communication: 8 },
      strengths: [],
      gaps: [],
      partial: false,
      feedbackVerdict: true,
      feedbackNote: null,
      createdAt: new Date('2026-12-13T09:00:00Z'),
      updatedAt: new Date('2026-12-13T09:02:00Z'),
      session: {
        id: 'sess-2',
        status: 'COMPLETED',
        practice: false,
        baseline: false,
        config: { topic: 'system-design' },
        state: {},
        startedAt: new Date('2026-12-13T08:30:00Z'),
        messages: [],
      },
    },
    {
      id: 'rep-3',
      sessionId: 'sess-3',
      userId: 'u1',
      overall: 7,
      dimensions: { correctness: 7, depth: 7, tradeoffs: 7, communication: 7 },
      strengths: [],
      gaps: [],
      partial: true,
      feedbackVerdict: null,
      feedbackNote: null,
      createdAt: new Date('2026-12-12T09:00:00Z'),
      updatedAt: new Date('2026-12-12T09:00:00Z'),
      session: {
        id: 'sess-3',
        status: 'ABANDONED',
        practice: false,
        baseline: false,
        config: { topic: 'postgres' },
        state: { completionReason: 'ABANDONED' },
        startedAt: new Date('2026-12-12T08:30:00Z'),
        messages: [],
      },
    },
  ];

  it('filters disagreed reports and preserves topic-scoped summary counts', async () => {
    const findManyMock = vi.fn().mockResolvedValue(sampleRows);
    const mockDb = { report: { findMany: findManyMock } };

    const result = await queryReportFeedback(
      {
        userId: 'u1',
        verdict: 'disagree',
        topicId: 'system-design',
        includeTranscript: true,
      },
      mockDb as unknown as DbClient,
    );

    expect(result.summary).toEqual({
      totalReports: 2,
      ratedCount: 2,
      agreeCount: 1,
      disagreeCount: 1,
      unratedCount: 0,
      withNotesCount: 1,
      disagreementRatePercent: 50,
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      reportId: 'rep-1',
      sessionId: 'sess-1',
      topicId: 'system-design',
      topicTitle: 'System design',
      feedbackVerdict: false,
      feedbackNote: 'I computed QPS in turn 3 before probing.',
      takeaway: 'Did not compute QPS bounds.',
      gapsCount: 1,
      strengthsCount: 1,
    });
    expect(result.items[0].transcript).toEqual([
      { id: 'm1', role: 'INTERVIEWER', content: 'Design a cache layer.' },
      { id: 'm2', role: 'YOU', content: 'Peak QPS is 50k.' },
    ]);
  });

  it('filters by hasNote and omits transcript when includeTranscript is false', async () => {
    const findManyMock = vi.fn().mockResolvedValue(sampleRows);
    const mockDb = { report: { findMany: findManyMock } };

    const result = await queryReportFeedback(
      {
        userId: 'u1',
        verdict: 'rated',
        hasNote: true,
        includeTranscript: false,
      },
      mockDb as unknown as DbClient,
    );

    expect(result.summary.totalReports).toBe(3);
    expect(result.summary.unratedCount).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].sessionId).toBe('sess-1');
    expect(result.items[0].transcript).toBeUndefined();
  });

  it('skips getAllConcepts when no items match the filter', async () => {
    const findManyMock = vi.fn().mockResolvedValue([sampleRows[2]]);
    const mockDb = { report: { findMany: findManyMock } };

    const result = await queryReportFeedback(
      { userId: 'u1', verdict: 'disagree' },
      mockDb as unknown as DbClient,
    );

    expect(result.items).toEqual([]);
    expect(result.summary.totalReports).toBe(1);
    expect(result.summary.unratedCount).toBe(1);
    expect(getAllConceptsMock).not.toHaveBeenCalled();
  });
});
