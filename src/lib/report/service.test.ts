import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportGapItem, ReportStrengthItem } from './types';
import type { DbClient } from './service';

const getAllConceptsMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {},
}));

vi.mock('@/lib/curriculum', () => ({
  getAllConcepts: () => getAllConceptsMock(),
}));

const { deriveTakeawaySentence, getReportViewData } = await import('./service');

beforeEach(() => {
  vi.clearAllMocks();
  getAllConceptsMock.mockResolvedValue([]);
});

describe('deriveTakeawaySentence', () => {
  it('prioritizes high-severity gap note', () => {
    const gaps: ReportGapItem[] = [
      {
        conceptId: 'c1',
        conceptTitle: 'Capacity estimation',
        severity: 'low',
        note: 'Could be slightly faster.',
      },
      {
        conceptId: 'c2',
        conceptTitle: 'Data partitioning',
        severity: 'high',
        note: 'your designs do not quantify: you named the tradeoff but never sized it',
      },
    ];
    const strengths: ReportStrengthItem[] = [];

    const takeaway = deriveTakeawaySentence(gaps, strengths, 6);
    expect(takeaway).toBe(
      'Your designs do not quantify: you named the tradeoff but never sized it.',
    );
  });

  it('falls back to medium-severity gap note if no high-severity gap exists', () => {
    const gaps: ReportGapItem[] = [
      {
        conceptId: 'c1',
        conceptTitle: 'Caching strategies',
        severity: 'medium',
        note: 'did not specify cache invalidation strategies under high concurrency.',
      },
    ];
    const takeaway = deriveTakeawaySentence(gaps, [], 6);
    expect(takeaway).toBe(
      'Did not specify cache invalidation strategies under high concurrency.',
    );
  });

  it('returns clean default when no gaps and strong performance', () => {
    const strengths: ReportStrengthItem[] = [
      { conceptId: 'c1', conceptTitle: 'Caching', note: 'Accurate sizing.' },
    ];
    const takeaway = deriveTakeawaySentence([], strengths, 8);
    expect(takeaway).toContain('Demonstrated sound core principles');
  });
});

describe('getReportViewData', () => {
  it('returns null if session not found or forbidden', async () => {
    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };

    const res = await getReportViewData(
      's1',
      'u1',
      mockDb as unknown as DbClient,
    );
    expect(res).toBeNull();
  });

  it('returns null if session userId does not match', async () => {
    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue({
          id: 's1',
          userId: 'other-user',
        }),
      },
    };

    const res = await getReportViewData(
      's1',
      'u1',
      mockDb as unknown as DbClient,
    );
    expect(res).toBeNull();
  });

  it('assembles report view data cleanly for a completed session', async () => {
    getAllConceptsMock.mockResolvedValue([
      {
        id: 'capacity-estimation',
        title: 'Capacity estimation',
        summary: 'Sizing',
      },
      {
        id: 'caching-strategies',
        title: 'Caching strategies',
        summary: 'Cache',
      },
    ]);

    const mockSession = {
      id: 'session-123',
      userId: 'user-1',
      practice: false,
      baseline: false,
      status: 'COMPLETED',
      startedAt: new Date('2026-09-15T10:00:00Z'),
      endedAt: new Date('2026-09-15T10:35:00Z'),
      config: {
        topic: 'system-design',
        style: 'big tech',
        length: 'standard',
      },
      state: { completionReason: 'TURN_CAP' },
      report: {
        overall: 7,
        dimensions: {
          correctness: 8,
          depth: 7,
          tradeoffs: 6,
          communication: 7,
        },
        strengths: [
          {
            conceptId: 'caching-strategies',
            note: 'Named cache-aside clearly.',
          },
        ],
        gaps: [
          {
            conceptId: 'capacity-estimation',
            severity: 'high',
            note: 'did not calculate write IOPS.',
          },
        ],
        modelAnswer:
          'A senior engineer would first size the storage footprint...',
        partial: false,
        feedbackVerdict: false,
        feedbackNote: 'Explained IOPS clearly in the second follow-up.',
      },
      reportJob: {
        status: 'COMPLETED',
      },
      messages: [
        {
          id: 'm1',
          role: 'ASSISTANT',
          content: 'Design a distributed rate limiter.',
          createdAt: new Date('2026-09-15T10:01:00Z'),
        },
        {
          id: 'm2',
          role: 'USER',
          content: 'I would use Redis token bucket.',
          createdAt: new Date('2026-09-15T10:03:00Z'),
        },
      ],
    };

    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue(mockSession),
      },
    };

    const res = await getReportViewData(
      'session-123',
      'user-1',
      mockDb as unknown as DbClient,
    );

    expect(res).not.toBeNull();
    expect(res?.sessionId).toBe('session-123');
    expect(res?.sessionClass).toBe('normal');
    expect(res?.durationMinutes).toBe(35);
    expect(res?.takeaway).toBe('Did not calculate write IOPS.');
    expect(res?.modelAnswer).toBe(
      'A senior engineer would first size the storage footprint...',
    );
    expect(res?.dimensionScores.correctness).toBe(8);
    expect(res?.dimensionScores.tradeoffs).toBe(6);
    expect(res?.gaps[0].conceptTitle).toBe('Capacity estimation');
    expect(res?.gaps[0].severity).toBe('high');
    expect(res?.transcript).toHaveLength(2);
    expect(res?.transcript[0].role).toBe('INTERVIEWER');
    expect(res?.transcript[1].role).toBe('YOU');
    expect(res?.feedbackVerdict).toBe(false);
    expect(res?.feedbackNote).toBe(
      'Explained IOPS clearly in the second follow-up.',
    );
  });

  it('marks practice session class correctly', async () => {
    const mockSession = {
      id: 'session-prac',
      userId: 'user-1',
      practice: true,
      status: 'COMPLETED',
      startedAt: new Date(),
      config: { topic: 'nodejs' },
      report: null,
      reportJob: { status: 'PENDING' },
      messages: [],
    };

    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue(mockSession),
      },
    };

    const res = await getReportViewData(
      'session-prac',
      'user-1',
      mockDb as unknown as DbClient,
    );
    expect(res?.sessionClass).toBe('practice');
    expect(res?.isPractice).toBe(true);
    expect(res?.jobStatus).toBe('PENDING');
    expect(res?.hasReport).toBe(false);
    expect(res?.feedbackVerdict).toBeNull();
    expect(res?.feedbackNote).toBeNull();
    expect(getAllConceptsMock).not.toHaveBeenCalled();
  });

  it('returns null if session has neither report nor reportJob', async () => {
    const mockSession = {
      id: 'session-no-eval',
      userId: 'user-1',
      practice: false,
      status: 'ACTIVE',
      startedAt: new Date(),
      config: { topic: 'system-design' },
      report: null,
      reportJob: null,
      messages: [],
    };

    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue(mockSession),
      },
    };

    const res = await getReportViewData(
      'session-no-eval',
      'user-1',
      mockDb as unknown as DbClient,
    );
    expect(res).toBeNull();
  });

  it('marks partial session class correctly when abandoned or manually ended', async () => {
    const mockSession = {
      id: 'session-part',
      userId: 'user-1',
      practice: false,
      status: 'ABANDONED',
      startedAt: new Date(),
      config: { topic: 'postgres' },
      state: { completionReason: 'MANUAL_END' },
      report: { partial: true },
      reportJob: { status: 'COMPLETED' },
      messages: [],
    };

    const mockDb = {
      session: {
        findUnique: vi.fn().mockResolvedValue(mockSession),
      },
    };

    const res = await getReportViewData(
      'session-part',
      'user-1',
      mockDb as unknown as DbClient,
    );
    expect(res?.sessionClass).toBe('partial');
    expect(res?.isPartial).toBe(true);
    expect(res?.hasReport).toBe(true);
  });
});
