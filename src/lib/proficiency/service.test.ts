import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportData } from '@/lib/evaluator/types';
import type { DbClient } from './service';

const userConceptProficiencyFindManyMock = vi.fn();
const userConceptProficiencyUpsertMock = vi.fn();
const getConceptsByTopicMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    userConceptProficiency: {
      findMany: userConceptProficiencyFindManyMock,
      upsert: userConceptProficiencyUpsertMock,
    },
  },
}));

vi.mock('@/lib/curriculum', () => ({
  getConceptsByTopic: getConceptsByTopicMock,
}));

const {
  getUserProficiencies,
  getTopicReadiness,
  getDerivedDifficultyForTopic,
  buildProficiencyUpserts,
  applyReportToProficiencies,
} = await import('./service');

describe('Proficiency Service (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getUserProficiencies', () => {
    it('queries proficiencies for a given user', async () => {
      userConceptProficiencyFindManyMock.mockResolvedValue([
        {
          id: 'p1',
          userId: 'user-1',
          conceptId: 'cache-invalidation',
          score: 60,
          assessed: true,
        },
      ]);

      const result = await getUserProficiencies('user-1');

      expect(userConceptProficiencyFindManyMock).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { conceptId: 'asc' },
      });
      expect(result).toHaveLength(1);
      expect(result[0].score).toBe(60);
    });

    it('filters by conceptIds when provided', async () => {
      userConceptProficiencyFindManyMock.mockResolvedValue([]);

      await getUserProficiencies('user-1', ['c1', 'c2']);

      expect(userConceptProficiencyFindManyMock).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          conceptId: { in: ['c1', 'c2'] },
        },
        orderBy: { conceptId: 'asc' },
      });
    });

    it('filters strictly when empty conceptIds array is provided', async () => {
      userConceptProficiencyFindManyMock.mockResolvedValue([]);

      const result = await getUserProficiencies('user-1', []);

      expect(userConceptProficiencyFindManyMock).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          conceptId: { in: [] },
        },
        orderBy: { conceptId: 'asc' },
      });
      expect(result).toEqual([]);
    });
  });

  describe('getTopicReadiness', () => {
    it('returns score: null when topic has no curriculum concepts', async () => {
      getConceptsByTopicMock.mockResolvedValue([]);

      const readiness = await getTopicReadiness('user-1', 'nonexistent-topic');

      expect(readiness.score).toBeNull();
      expect(readiness.assessedCount).toBe(0);
      expect(readiness.totalCount).toBe(0);
    });

    it('returns score: null when no concepts in topic have been assessed', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c1', title: 'Concept 1' },
        { id: 'c2', title: 'Concept 2' },
      ]);
      userConceptProficiencyFindManyMock.mockResolvedValue([
        { conceptId: 'c1', score: 50, assessed: false },
        { conceptId: 'c2', score: 50, assessed: false },
      ]);

      const readiness = await getTopicReadiness('user-1', 'system-design');

      expect(readiness.score).toBeNull();
      expect(readiness.assessedCount).toBe(0);
      expect(readiness.totalCount).toBe(2);
    });

    it('calculates average excluding unassessed concepts', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c1', title: 'Concept 1' },
        { id: 'c2', title: 'Concept 2' },
        { id: 'c3', title: 'Concept 3' },
      ]);
      userConceptProficiencyFindManyMock.mockResolvedValue([
        { conceptId: 'c1', score: 70, assessed: true },
        { conceptId: 'c2', score: 90, assessed: true },
        { conceptId: 'c3', score: 50, assessed: false },
      ]);

      const readiness = await getTopicReadiness('user-1', 'system-design');

      // (70 + 90) / 2 = 80
      expect(readiness.score).toBe(80);
      expect(readiness.assessedCount).toBe(2);
      expect(readiness.totalCount).toBe(3);
    });
  });

  describe('applyReportToProficiencies', () => {
    it('returns empty array when report has no strengths or gaps', async () => {
      const emptyReport: ReportData = {
        overall: 8,
        dimensions: {
          correctness: 8,
          depth: 8,
          tradeoffs: 8,
          communication: 8,
        },
        strengths: [],
        gaps: [],
        modelAnswer: 'ans',
      };

      const result = await applyReportToProficiencies(
        {
          userConceptProficiency: {
            findMany: userConceptProficiencyFindManyMock,
            upsert: userConceptProficiencyUpsertMock,
          },
        } as unknown as DbClient,
        { userId: 'user-1', report: emptyReport },
      );

      expect(result).toEqual([]);
      expect(userConceptProficiencyFindManyMock).not.toHaveBeenCalled();
      expect(userConceptProficiencyUpsertMock).not.toHaveBeenCalled();
    });

    it('updates proficiencies atomically through transaction client', async () => {
      const report: ReportData = {
        overall: 8,
        dimensions: {
          correctness: 8,
          depth: 8,
          tradeoffs: 8,
          communication: 8,
        },
        strengths: [
          {
            conceptId: 'cache-invalidation',
            note: 'Clear write-through explanation',
          },
        ],
        gaps: [
          {
            conceptId: 'db-indexing',
            severity: 'high',
            note: 'Did not address write overhead',
          },
        ],
        modelAnswer: 'ans',
      };

      // Mock existing records
      userConceptProficiencyFindManyMock.mockResolvedValue([
        {
          id: 'p1',
          userId: 'user-1',
          conceptId: 'cache-invalidation',
          score: 50,
          assessed: true,
          reps: 1,
          easeFactor: 2.5,
          intervalDays: 1,
          nextReviewAt: new Date('2026-09-14'),
        },
      ]);

      userConceptProficiencyUpsertMock.mockImplementation(
        (args: {
          where: { userId_conceptId: { userId: string; conceptId: string } };
          create: { score: number };
        }) => ({
          id: 'mock-id',
          userId: args.where.userId_conceptId.userId,
          conceptId: args.where.userId_conceptId.conceptId,
          score: args.create.score,
          assessed: true,
        }),
      );

      const mockTx = {
        userConceptProficiency: {
          findMany: userConceptProficiencyFindManyMock,
          upsert: userConceptProficiencyUpsertMock,
        },
      };

      const results = await applyReportToProficiencies(
        mockTx as unknown as DbClient,
        {
          userId: 'user-1',
          report,
        },
      );

      expect(userConceptProficiencyFindManyMock).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          conceptId: {
            in: expect.arrayContaining(['cache-invalidation', 'db-indexing']),
          },
        },
      });

      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledTimes(2);

      // Strength on cache-invalidation: 50 -> 60
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith({
        where: {
          userId_conceptId: {
            userId: 'user-1',
            conceptId: 'cache-invalidation',
          },
        },
        create: expect.objectContaining({
          userId: 'user-1',
          conceptId: 'cache-invalidation',
          score: 60,
          assessed: true,
        }),
        update: {
          score: 60,
          assessed: true,
        },
      });

      // High gap on unassessed db-indexing: baseline 50 -> 40
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith({
        where: {
          userId_conceptId: { userId: 'user-1', conceptId: 'db-indexing' },
        },
        create: expect.objectContaining({
          userId: 'user-1',
          conceptId: 'db-indexing',
          score: 40,
          assessed: true,
        }),
        update: {
          score: 40,
          assessed: true,
        },
      });

      expect(results).toHaveLength(2);
    });
  });

  describe('buildProficiencyUpserts', () => {
    it('returns empty array when report touches zero concepts', async () => {
      const emptyReport: ReportData = {
        overall: 8,
        dimensions: {
          correctness: 8,
          depth: 8,
          tradeoffs: 8,
          communication: 8,
        },
        strengths: [],
        gaps: [],
        modelAnswer: 'ans',
      };

      const ops = await buildProficiencyUpserts(
        {
          userConceptProficiency: {
            findMany: userConceptProficiencyFindManyMock,
            upsert: userConceptProficiencyUpsertMock,
          },
        } as unknown as DbClient,
        { userId: 'user-1', report: emptyReport },
      );

      expect(ops).toEqual([]);
      expect(userConceptProficiencyFindManyMock).not.toHaveBeenCalled();
    });

    it('returns upsert promises for each touched concept', async () => {
      const report: ReportData = {
        overall: 8,
        dimensions: {
          correctness: 8,
          depth: 8,
          tradeoffs: 8,
          communication: 8,
        },
        strengths: [{ conceptId: 'c1', note: 'Good' }],
        gaps: [],
        modelAnswer: 'ans',
      };

      userConceptProficiencyFindManyMock.mockResolvedValue([]);
      userConceptProficiencyUpsertMock.mockReturnValue({ id: 'promise-1' });

      const mockTx = {
        userConceptProficiency: {
          findMany: userConceptProficiencyFindManyMock,
          upsert: userConceptProficiencyUpsertMock,
        },
      };

      const ops = await buildProficiencyUpserts(mockTx as unknown as DbClient, {
        userId: 'user-1',
        report,
      });

      expect(ops).toHaveLength(1);
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_conceptId: { userId: 'user-1', conceptId: 'c1' } },
        }),
      );
    });

    it('seeds neutral baseline concepts with assessed: true and score: 50.0', async () => {
      const report: ReportData = {
        overall: 8,
        dimensions: {
          correctness: 8,
          depth: 8,
          tradeoffs: 8,
          communication: 8,
        },
        strengths: [{ conceptId: 'c1', note: 'Strong answer' }],
        gaps: [],
        modelAnswer: 'ans',
      };

      // c1 has strength, c2 is neutral baseline concept, c3 was not asked
      userConceptProficiencyFindManyMock.mockResolvedValue([]);
      userConceptProficiencyUpsertMock.mockImplementation(
        (args: { create: unknown }) => args.create,
      );

      const mockTx = {
        userConceptProficiency: {
          findMany: userConceptProficiencyFindManyMock,
          upsert: userConceptProficiencyUpsertMock,
        },
      };

      const ops = await buildProficiencyUpserts(mockTx as unknown as DbClient, {
        userId: 'user-1',
        report,
        baselineConceptIds: ['c1', 'c2'],
      });

      expect(ops).toHaveLength(2);

      // c1: strength raises from baseline 50 -> 60
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_conceptId: { userId: 'user-1', conceptId: 'c1' } },
          create: expect.objectContaining({
            userId: 'user-1',
            conceptId: 'c1',
            score: 60,
            assessed: true,
          }),
        }),
      );

      // c2: neutral seeds at baseline score 50.0 and assessed: true
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_conceptId: { userId: 'user-1', conceptId: 'c2' } },
          create: expect.objectContaining({
            userId: 'user-1',
            conceptId: 'c2',
            score: 50,
            assessed: true,
          }),
          update: expect.objectContaining({
            score: 50,
            assessed: true,
          }),
        }),
      );

      // c3 (not asked) is never upserted
      expect(userConceptProficiencyUpsertMock).not.toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_conceptId: { userId: 'user-1', conceptId: 'c3' } },
        }),
      );
    });
  });

  describe('getDerivedDifficultyForTopic', () => {
    it('returns default difficulty 3 when topic has zero concepts', async () => {
      getConceptsByTopicMock.mockResolvedValue([]);

      const result = await getDerivedDifficultyForTopic(
        'user-1',
        'unknown-topic',
      );

      expect(result).toEqual({ systemDifficulty: 3 });
      expect(userConceptProficiencyFindManyMock).not.toHaveBeenCalled();
    });

    it('returns default difficulty 3 when all topic concepts are unassessed', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c1', title: 'Concept 1' },
        { id: 'c2', title: 'Concept 2' },
      ]);
      userConceptProficiencyFindManyMock.mockResolvedValue([
        { conceptId: 'c1', score: 50, assessed: false },
        { conceptId: 'c2', score: 50, assessed: false },
      ]);

      const result = await getDerivedDifficultyForTopic(
        'user-1',
        'system-design',
      );

      expect(result).toEqual({ systemDifficulty: 3 });
      expect(userConceptProficiencyFindManyMock).toHaveBeenCalledWith({
        where: { userId: 'user-1', conceptId: { in: ['c1', 'c2'] } },
        orderBy: { conceptId: 'asc' },
      });
    });

    it('derives difficulty 4 when assessed concept score is 75', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c1', title: 'Concept 1' },
      ]);
      userConceptProficiencyFindManyMock.mockResolvedValue([
        { conceptId: 'c1', score: 75, assessed: true },
      ]);

      const result = await getDerivedDifficultyForTopic(
        'user-1',
        'system-design',
      );

      expect(result).toEqual({ systemDifficulty: 4 });
    });

    it('derives difficulty 1 when assessed concept score is 20', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c1', title: 'Concept 1' },
      ]);
      userConceptProficiencyFindManyMock.mockResolvedValue([
        { conceptId: 'c1', score: 20, assessed: true },
      ]);

      const result = await getDerivedDifficultyForTopic(
        'user-1',
        'system-design',
      );

      expect(result).toEqual({ systemDifficulty: 1 });
    });

    it('derives difficulty 5 when assessed concept score is 90', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c1', title: 'Concept 1' },
      ]);
      userConceptProficiencyFindManyMock.mockResolvedValue([
        { conceptId: 'c1', score: 90, assessed: true },
      ]);

      const result = await getDerivedDifficultyForTopic(
        'user-1',
        'system-design',
      );

      expect(result).toEqual({ systemDifficulty: 5 });
    });
  });
});
