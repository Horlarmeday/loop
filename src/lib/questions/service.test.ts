import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '@prisma/client';

const findManyMock = vi.fn();
const createMock = vi.fn();
const upsertExposureMock = vi.fn();
const getConceptMock = vi.fn();
const getConceptsByTopicMock = vi.fn();
const generateQuestionsForConceptMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    question: {
      findMany: findManyMock,
      create: createMock,
    },
    userQuestionExposure: {
      upsert: upsertExposureMock,
    },
  },
}));

vi.mock('@/lib/curriculum', () => ({
  getConcept: getConceptMock,
  getConceptsByTopic: getConceptsByTopicMock,
}));

vi.mock('./generate', () => ({
  generateQuestionsForConcept: generateQuestionsForConceptMock,
}));

const {
  getAvailableQuestionForConcept,
  getAvailableQuestionForTopic,
  getAvailableQuestionForActiveTopics,
  recordQuestionExposure,
  isSessionApproved,
} = await import('./service');

describe('Question Service (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getAvailableQuestionForConcept', () => {
    const conceptId = 'cache-invalidation';
    const userId = 'user-1';

    it('strictly prefers approved questions over unapproved questions', async () => {
      const approvedQuestion: Question = {
        id: 'q-approved',
        conceptId,
        kind: 'INTERVIEW',
        prompt: 'Approved prompt',
        modelAnswer: 'Approved answer',
        difficulty: 3,
        source: 'generated',
        approved: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      findManyMock.mockResolvedValueOnce([approvedQuestion]);

      const chosen = await getAvailableQuestionForConcept(conceptId, {
        userId,
      });

      expect(chosen.id).toBe('q-approved');
      expect(chosen.approved).toBe(true);
      expect(generateQuestionsForConceptMock).not.toHaveBeenCalled();
      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            conceptId,
            approved: true,
          }),
        }),
      );
    });

    it('draws an unapproved question when no approved question exists', async () => {
      const unapprovedQuestion: Question = {
        id: 'q-unapproved-only',
        conceptId,
        kind: 'INTERVIEW',
        prompt: 'Unapproved prompt',
        modelAnswer: 'Unapproved answer',
        difficulty: 3,
        source: 'generated',
        approved: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      findManyMock
        .mockResolvedValueOnce([]) // 0 approved
        .mockResolvedValueOnce([unapprovedQuestion]); // 1 unapproved

      const chosen = await getAvailableQuestionForConcept(conceptId, {
        userId,
      });

      expect(chosen.id).toBe('q-unapproved-only');
      expect(chosen.approved).toBe(false);
      expect(generateQuestionsForConceptMock).not.toHaveBeenCalled();
    });

    it('lazily generates questions when no questions exist in cache', async () => {
      findManyMock.mockResolvedValue([]); // 0 candidates

      getConceptMock.mockResolvedValue({
        id: conceptId,
        title: 'Cache Invalidation',
        summary: 'Cache invalidation tradeoffs',
        topicId: 'system-design',
      });

      generateQuestionsForConceptMock.mockResolvedValue([
        {
          kind: 'INTERVIEW',
          prompt: 'Generated interview prompt',
          modelAnswer: 'Generated answer',
          difficulty: 3,
        },
        {
          kind: 'QUIZ',
          prompt: 'Generated quiz prompt',
          modelAnswer: 'Generated quiz answer',
          difficulty: 2,
        },
      ]);

      createMock.mockImplementation(async ({ data }) => ({
        id: `q-${data.kind.toLowerCase()}`,
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));

      const chosen = await getAvailableQuestionForConcept(conceptId, {
        userId,
        kind: 'INTERVIEW',
      });

      expect(generateQuestionsForConceptMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: conceptId }),
        expect.objectContaining({ interviewCount: 1, quizCount: 0 }),
      );
      expect(createMock).toHaveBeenCalledTimes(2);
      expect(chosen.kind).toBe('INTERVIEW');
      expect(chosen.approved).toBe(false);
    });

    it('requests quiz-only generation on hot-path QUIZ miss', async () => {
      findManyMock.mockResolvedValue([]);
      getConceptMock.mockResolvedValue({
        id: conceptId,
        title: 'Cache Invalidation',
        summary: 'Cache invalidation tradeoffs',
        topicId: 'system-design',
      });
      generateQuestionsForConceptMock.mockResolvedValue([
        {
          kind: 'QUIZ',
          prompt: 'Generated quiz prompt',
          modelAnswer: 'Generated quiz answer',
          difficulty: 2,
        },
      ]);
      createMock.mockImplementation(async ({ data }) => ({
        id: `q-${data.kind.toLowerCase()}`,
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));

      const chosen = await getAvailableQuestionForConcept(conceptId, {
        userId,
        kind: 'QUIZ',
      });

      expect(generateQuestionsForConceptMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: conceptId }),
        expect.objectContaining({ interviewCount: 0, quizCount: 1 }),
      );
      expect(chosen.kind).toBe('QUIZ');
    });

    it('filters out excluded question IDs in query', async () => {
      findManyMock.mockResolvedValue([
        {
          id: 'q-valid',
          conceptId,
          kind: 'INTERVIEW',
          prompt: 'Valid prompt',
          modelAnswer: 'Answer',
          difficulty: 3,
          source: 'generated',
          approved: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      await getAvailableQuestionForConcept(conceptId, {
        userId,
        excludeQuestionIds: ['q-excluded-1', 'q-excluded-2'],
      });

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { notIn: ['q-excluded-1', 'q-excluded-2'] },
            exposures: { none: { userId } },
          }),
        }),
      );
    });
  });

  describe('getAvailableQuestionForTopic', () => {
    const topicId = 'system-design';
    const userId = 'user-1';

    it('selects approved questions across concepts in the topic', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'concept-a', title: 'Concept A' },
        { id: 'concept-b', title: 'Concept B' },
      ]);

      const approvedQuestion: Question = {
        id: 'q-topic-approved',
        conceptId: 'concept-b',
        kind: 'INTERVIEW',
        prompt: 'Approved topic question',
        modelAnswer: 'Answer',
        difficulty: 3,
        source: 'generated',
        approved: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      findManyMock.mockResolvedValue([approvedQuestion]);

      const chosen = await getAvailableQuestionForTopic(topicId, { userId });

      expect(chosen.id).toBe('q-topic-approved');
      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            conceptId: { in: ['concept-a', 'concept-b'] },
            approved: true,
          }),
        }),
      );
    });
  });

  describe('recordQuestionExposure', () => {
    it('upserts UserQuestionExposure at the point the question is served', async () => {
      upsertExposureMock.mockResolvedValue({
        id: 'exp-1',
        userId: 'user-123',
        questionId: 'q-456',
        lastSeenAt: new Date(),
        createdAt: new Date(),
      });

      await recordQuestionExposure({
        userId: 'user-123',
        questionId: 'q-456',
      });

      expect(upsertExposureMock).toHaveBeenCalledWith({
        where: {
          userId_questionId: {
            userId: 'user-123',
            questionId: 'q-456',
          },
        },
        create: {
          userId: 'user-123',
          questionId: 'q-456',
          lastSeenAt: expect.any(Date),
        },
        update: {
          lastSeenAt: expect.any(Date),
        },
      });
    });
  });

  describe('isSessionApproved', () => {
    it('returns true when empty askedQuestionIds', async () => {
      const result = await isSessionApproved([]);
      expect(result).toBe(true);
      expect(findManyMock).not.toHaveBeenCalled();
    });

    it('returns true when all asked questions were approved', async () => {
      findManyMock.mockResolvedValue([
        { id: 'q-1', approved: true },
        { id: 'q-2', approved: true },
      ]);

      const result = await isSessionApproved(['q-1', 'q-2']);
      expect(result).toBe(true);
    });

    it('returns true when askedQuestionIds has duplicate IDs and all unique questions were approved', async () => {
      findManyMock.mockResolvedValue([
        { id: 'q-1', approved: true },
        { id: 'q-2', approved: true },
      ]);

      const result = await isSessionApproved(['q-1', 'q-2', 'q-1']);
      expect(result).toBe(true);
      expect(findManyMock).toHaveBeenCalledWith({
        where: { id: { in: ['q-1', 'q-2'] } },
        select: { id: true, approved: true },
      });
    });

    it('returns false when at least one asked question was unapproved', async () => {
      findManyMock.mockResolvedValue([
        { id: 'q-1', approved: true },
        { id: 'q-2', approved: false },
      ]);

      const result = await isSessionApproved(['q-1', 'q-2']);
      expect(result).toBe(false);
    });

    it('returns false if an asked question was not found in DB', async () => {
      findManyMock.mockResolvedValue([{ id: 'q-1', approved: true }]);

      const result = await isSessionApproved(['q-1', 'q-missing']);
      expect(result).toBe(false);
    });
  });

  describe('getAvailableQuestionForActiveTopics', () => {
    it('throws when topicIds is empty', async () => {
      await expect(
        getAvailableQuestionForActiveTopics([], { userId: 'user-1' }),
      ).rejects.toThrow('Active topics cannot be empty');
    });

    it('returns question from first matching topic with questions', async () => {
      getConceptsByTopicMock.mockImplementation(async (topicId: string) => {
        if (topicId === 'system-design') {
          return [{ id: 'cache-inv', topicId: 'system-design' }];
        }
        return [];
      });

      findManyMock.mockResolvedValueOnce([
        {
          id: 'q-sys-1',
          conceptId: 'cache-inv',
          kind: 'INTERVIEW',
          prompt: 'System design question',
          modelAnswer: 'Answer',
          approved: true,
        },
      ]);

      const result = await getAvailableQuestionForActiveTopics(
        ['system-design', 'postgres'],
        { userId: 'user-1' },
      );

      expect(result.topicId).toBe('system-design');
      expect(result.question.id).toBe('q-sys-1');
    });

    it('propagates abort signal immediately without attempting subsequent topics', async () => {
      const controller = new AbortController();
      controller.abort(new Error('Operation aborted'));

      await expect(
        getAvailableQuestionForActiveTopics(['system-design', 'postgres'], {
          userId: 'user-1',
          signal: controller.signal,
        }),
      ).rejects.toThrow('Operation aborted');

      expect(getConceptsByTopicMock).not.toHaveBeenCalled();
    });

    it('throws descriptive error when all candidate topics fail', async () => {
      getConceptsByTopicMock.mockResolvedValue([]); // returns no concepts -> causes error

      await expect(
        getAvailableQuestionForActiveTopics(['topic-a', 'topic-b'], {
          userId: 'user-1',
        }),
      ).rejects.toThrow(
        'No available questions could be found or generated for candidate topics: topic-a, topic-b',
      );
    });
  });
});
