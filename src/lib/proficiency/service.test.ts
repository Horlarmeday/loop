import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportData } from '@/lib/evaluator/types';
import type { DbClient } from './service';

const userConceptProficiencyFindManyMock = vi.fn();
const userConceptProficiencyFindUniqueMock = vi.fn();
const userConceptProficiencyUpsertMock = vi.fn();
const proficiencyEventCreateManyMock = vi.fn();
const proficiencyEventCreateMock = vi.fn();
const transactionMock = vi.fn();
const getConceptsByTopicMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    userConceptProficiency: {
      findMany: userConceptProficiencyFindManyMock,
      findUnique: userConceptProficiencyFindUniqueMock,
      upsert: userConceptProficiencyUpsertMock,
    },
    proficiencyEvent: {
      createMany: proficiencyEventCreateManyMock,
      create: proficiencyEventCreateMock,
    },
    $transaction: transactionMock,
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
  buildTutorProficiencyUpsert,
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
        proficiencyEvent: {
          createMany: proficiencyEventCreateManyMock,
        },
      };

      const results = await applyReportToProficiencies(
        mockTx as unknown as DbClient,
        {
          userId: 'user-1',
          report,
          sessionId: 'sess-1',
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
      expect(proficiencyEventCreateManyMock).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            userId: 'user-1',
            conceptId: 'cache-invalidation',
            sessionId: 'sess-1',
            source: 'INTERVIEW_REPORT',
            scoreBefore: 50,
            scoreAfter: 60,
            delta: 10,
            practice: false,
            partial: false,
            baseline: false,
            approved: true,
            evidence: {
              kind: 'interview_report',
              items: [
                { kind: 'strength', note: 'Clear write-through explanation' },
              ],
            },
          }),
          expect.objectContaining({
            userId: 'user-1',
            conceptId: 'db-indexing',
            sessionId: 'sess-1',
            source: 'INTERVIEW_REPORT',
            scoreBefore: null,
            scoreAfter: 40,
            delta: -10,
            practice: false,
            partial: false,
            baseline: false,
            approved: true,
            evidence: {
              kind: 'interview_report',
              items: [
                {
                  kind: 'gap',
                  severity: 'high',
                  note: 'Did not address write overhead',
                },
              ],
            },
          }),
        ]),
      });
    });

    it('wraps upserts and ProficiencyEvent creation in $transaction when given root client', async () => {
      const report: ReportData = {
        overall: 7,
        dimensions: {
          correctness: 7,
          depth: 7,
          tradeoffs: 7,
          communication: 7,
        },
        strengths: [{ conceptId: 'c1', note: 'Good' }],
        gaps: [{ conceptId: 'c1', severity: 'low', note: 'Minor edge case' }],
        modelAnswer: 'ans',
      };

      userConceptProficiencyFindManyMock.mockResolvedValue([]);
      userConceptProficiencyUpsertMock.mockReturnValue(
        Promise.resolve({
          id: 'u1',
          conceptId: 'c1',
          score: 57,
          assessed: true,
        }),
      );
      proficiencyEventCreateManyMock.mockReturnValue(
        Promise.resolve({ count: 1 }),
      );
      transactionMock.mockImplementation(async (ops: Promise<unknown>[]) =>
        Promise.all(ops),
      );

      const results = await applyReportToProficiencies(
        {
          userConceptProficiency: {
            findMany: userConceptProficiencyFindManyMock,
            upsert: userConceptProficiencyUpsertMock,
          },
          proficiencyEvent: {
            createMany: proficiencyEventCreateManyMock,
          },
          $transaction: transactionMock,
        } as unknown as DbClient,
        {
          userId: 'user-1',
          report,
          sessionId: 'sess-tx',
          practice: true,
          partial: true,
        },
      );

      expect(transactionMock).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(1);
      expect(proficiencyEventCreateManyMock).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            conceptId: 'c1',
            sessionId: 'sess-tx',
            scoreBefore: null,
            scoreAfter: 57,
            delta: 7,
            practice: true,
            partial: true,
            evidence: {
              kind: 'interview_report',
              items: [
                { kind: 'strength', note: 'Good' },
                { kind: 'gap', severity: 'low', note: 'Minor edge case' },
              ],
            },
          }),
        ],
      });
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
      proficiencyEventCreateManyMock.mockReturnValue({ count: 1 });

      const mockTx = {
        userConceptProficiency: {
          findMany: userConceptProficiencyFindManyMock,
          upsert: userConceptProficiencyUpsertMock,
        },
        proficiencyEvent: {
          createMany: proficiencyEventCreateManyMock,
        },
      };

      const ops = await buildProficiencyUpserts(mockTx as unknown as DbClient, {
        userId: 'user-1',
        report,
      });

      expect(ops).toHaveLength(2);
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_conceptId: { userId: 'user-1', conceptId: 'c1' } },
        }),
      );
      expect(proficiencyEventCreateManyMock).toHaveBeenCalledTimes(1);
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
        proficiencyEvent: {
          createMany: proficiencyEventCreateManyMock,
        },
      };

      const ops = await buildProficiencyUpserts(mockTx as unknown as DbClient, {
        userId: 'user-1',
        report,
        baselineConceptIds: ['c1', 'c2'],
      });

      expect(ops).toHaveLength(3);
      expect(proficiencyEventCreateManyMock).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            conceptId: 'c1',
            scoreBefore: null,
            scoreAfter: 60,
            delta: 10,
            baseline: true,
          }),
          expect.objectContaining({
            conceptId: 'c2',
            scoreBefore: null,
            scoreAfter: 50,
            delta: 0,
            baseline: true,
            evidence: {
              kind: 'interview_report',
              items: [{ kind: 'baseline_neutral' }],
            },
          }),
        ]),
      });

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

  describe('buildTutorProficiencyUpsert', () => {
    it('builds atomic upsert and ProficiencyEvent for unassessed tutor quiz outcome', async () => {
      userConceptProficiencyFindUniqueMock.mockResolvedValue(null);
      userConceptProficiencyUpsertMock.mockReturnValue({ id: 'upsert-op' });
      proficiencyEventCreateMock.mockReturnValue({ id: 'event-op' });

      const mockTx = {
        userConceptProficiency: {
          findUnique: userConceptProficiencyFindUniqueMock,
          upsert: userConceptProficiencyUpsertMock,
        },
        proficiencyEvent: {
          create: proficiencyEventCreateMock,
        },
      };

      const res = await buildTutorProficiencyUpsert(
        mockTx as unknown as DbClient,
        {
          userId: 'user-1',
          conceptId: 'cache-invalidation',
          sessionId: 'lesson-1',
          summary: 'Nailed TTL tradeoff',
          outcome: {
            kind: 'quiz',
            correct: true,
            firstTry: true,
            isApproved: true,
          },
        },
      );

      expect(res.before).toEqual({ assessed: false, score: null });
      expect(res.after).toEqual({ assessed: true, score: 52.5 });
      expect(res.delta).toBe(2.5);
      expect(res.operations).toHaveLength(2);
      expect(proficiencyEventCreateMock).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-1',
          conceptId: 'cache-invalidation',
          sessionId: 'lesson-1',
          source: 'TUTOR_QUIZ',
          scoreBefore: null,
          scoreAfter: 52.5,
          delta: 2.5,
          practice: false,
          partial: false,
          baseline: false,
          approved: true,
          evidence: {
            kind: 'tutor_quiz',
            correct: true,
            firstTry: true,
            summary: 'Nailed TTL tradeoff',
          },
        }),
      });
    });

    it('builds ProficiencyEvent for assessed tutor articulation with half-weight unapproved question', async () => {
      userConceptProficiencyFindUniqueMock.mockResolvedValue({
        userId: 'user-1',
        conceptId: 'cache-invalidation',
        score: 60,
        assessed: true,
        reps: 0,
        easeFactor: 2.5,
        intervalDays: 0,
        nextReviewAt: new Date(),
      });
      userConceptProficiencyUpsertMock.mockReturnValue({ id: 'upsert-op' });
      proficiencyEventCreateMock.mockReturnValue({ id: 'event-op' });

      const mockTx = {
        userConceptProficiency: {
          findUnique: userConceptProficiencyFindUniqueMock,
          upsert: userConceptProficiencyUpsertMock,
        },
        proficiencyEvent: {
          create: proficiencyEventCreateMock,
        },
      };

      const res = await buildTutorProficiencyUpsert(
        mockTx as unknown as DbClient,
        {
          userId: 'user-1',
          conceptId: 'cache-invalidation',
          sessionId: 'lesson-2',
          summary: 'Concise articulation',
          outcome: {
            kind: 'articulation',
            verdict: 'STRONG',
            isApproved: false,
          },
        },
      );

      expect(res.before).toEqual({ assessed: true, score: 60 });
      expect(res.after).toEqual({ assessed: true, score: 61 });
      expect(res.delta).toBe(1);
      expect(proficiencyEventCreateMock).toHaveBeenCalledWith({
        data: expect.objectContaining({
          source: 'TUTOR_ARTICULATION',
          scoreBefore: 60,
          scoreAfter: 61,
          delta: 1,
          approved: false,
          evidence: {
            kind: 'tutor_articulation',
            verdict: 'STRONG',
            summary: 'Concise articulation',
          },
        }),
      });
    });
  });
});
