import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from './service';

const proficiencyEventFindManyMock = vi.fn();
const getConceptsByTopicMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    proficiencyEvent: {
      findMany: proficiencyEventFindManyMock,
    },
  },
}));

vi.mock('@/lib/curriculum', () => ({
  getConceptsByTopic: getConceptsByTopicMock,
}));

const {
  getUserProficiencyEvents,
  getConceptProficiencyHistory,
  getTopicProficiencyHistory,
} = await import('./history-service');

describe('Proficiency History Service (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getUserProficiencyEvents excludes practice and partial by default and clamps limit', async () => {
    proficiencyEventFindManyMock.mockResolvedValue([
      {
        id: 'ev-1',
        userId: 'user-1',
        conceptId: 'cache-invalidation',
        sessionId: 'sess-1',
        source: 'INTERVIEW_REPORT',
        scoreBefore: null,
        scoreAfter: 60,
        delta: 10,
        practice: false,
        partial: false,
        baseline: false,
        approved: true,
        evidence: {
          kind: 'interview_report',
          items: [{ kind: 'strength', note: 'Clear TTL tradeoffs' }],
        },
        createdAt: new Date('2026-12-01T10:00:00Z'),
      },
    ]);

    const res = await getUserProficiencyEvents('user-1', { limit: 99999 });

    expect(proficiencyEventFindManyMock).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        practice: false,
        partial: false,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 5000,
    });
    expect(res).toHaveLength(1);
    expect(res[0].evidence).toEqual({
      kind: 'interview_report',
      items: [{ kind: 'strength', note: 'Clear TTL tradeoffs' }],
    });
  });

  it('getConceptProficiencyHistory fetches up to until and computes excludedCounts accurately', async () => {
    const until = new Date('2026-12-10T00:00:00Z');
    proficiencyEventFindManyMock.mockResolvedValue([
      {
        id: 'ev-1',
        userId: 'user-1',
        conceptId: 'cache-invalidation',
        sessionId: 'sess-1',
        source: 'INTERVIEW_REPORT',
        scoreBefore: null,
        scoreAfter: 60,
        delta: 10,
        practice: false,
        partial: false,
        baseline: false,
        approved: true,
        evidence: { kind: 'interview_report', items: [] },
        createdAt: new Date('2026-12-01T10:00:00Z'),
      },
      {
        id: 'ev-2',
        userId: 'user-1',
        conceptId: 'cache-invalidation',
        sessionId: 'sess-p',
        source: 'INTERVIEW_REPORT',
        scoreBefore: 60,
        scoreAfter: 72,
        delta: 12,
        practice: true,
        partial: false,
        baseline: false,
        approved: true,
        evidence: { kind: 'interview_report', items: [] },
        createdAt: new Date('2026-12-02T10:00:00Z'),
      },
    ]);

    const history = await getConceptProficiencyHistory(
      'user-1',
      'cache-invalidation',
      {
        until,
      },
    );

    expect(proficiencyEventFindManyMock).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        conceptId: 'cache-invalidation',
        createdAt: { lte: until },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(history.points).toHaveLength(1);
    expect(history.excludedCounts.practice).toBe(1);
  });

  it('getTopicProficiencyHistory does not truncate pre-since rows in SQL so carry-forward remains exact', async () => {
    getConceptsByTopicMock.mockResolvedValue([
      { id: 'c1', title: 'C1' },
      { id: 'c2', title: 'C2' },
    ]);
    proficiencyEventFindManyMock.mockResolvedValue([
      {
        id: 'ev-pre',
        userId: 'user-1',
        conceptId: 'c1',
        sessionId: 'sess-pre',
        source: 'INTERVIEW_REPORT',
        scoreBefore: null,
        scoreAfter: 80,
        delta: 30,
        practice: false,
        partial: false,
        baseline: false,
        approved: true,
        evidence: { kind: 'interview_report', items: [] },
        createdAt: new Date('2026-11-15T10:00:00Z'),
      },
      {
        id: 'ev-in',
        userId: 'user-1',
        conceptId: 'c2',
        sessionId: 'sess-in',
        source: 'INTERVIEW_REPORT',
        scoreBefore: null,
        scoreAfter: 60,
        delta: 10,
        practice: false,
        partial: false,
        baseline: false,
        approved: true,
        evidence: { kind: 'interview_report', items: [] },
        createdAt: new Date('2026-12-05T10:00:00Z'),
      },
    ]);

    const since = new Date('2026-12-01T00:00:00Z');
    const history = await getTopicProficiencyHistory(
      'user-1',
      'system-design',
      { since },
      {
        proficiencyEvent: { findMany: proficiencyEventFindManyMock },
      } as unknown as DbClient,
    );

    // SQL query only filters by userId + conceptId (no gte: since)
    expect(proficiencyEventFindManyMock).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        conceptId: { in: ['c1', 'c2'] },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    expect(history.points).toHaveLength(1);
    expect(history.points[0].score).toBe(70);
    expect(history.points[0].assessedCount).toBe(2);
  });

  it('getTopicProficiencyHistory returns empty history without querying events when topic has no concepts', async () => {
    getConceptsByTopicMock.mockResolvedValue([]);

    const history = await getTopicProficiencyHistory('user-1', 'empty-topic');

    expect(proficiencyEventFindManyMock).not.toHaveBeenCalled();
    expect(history.points).toEqual([]);
    expect(history.totalConceptCount).toBe(0);
  });
});
