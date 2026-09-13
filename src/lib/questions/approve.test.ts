import { beforeEach, describe, expect, it, vi } from 'vitest';

const findManyMock = vi.fn();
const updateMock = vi.fn();
const deleteMock = vi.fn();
const getConceptsByTopicMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    question: {
      findMany: findManyMock,
      update: updateMock,
      delete: deleteMock,
    },
  },
}));

vi.mock('@/lib/curriculum', () => ({
  getConceptsByTopic: getConceptsByTopicMock,
}));

const {
  getUnapprovedQuestionsForTopic,
  approveQuestion,
  rejectQuestion,
  applyApprovalAction,
} = await import('./approve');

describe('Question Approval Logic (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getUnapprovedQuestionsForTopic', () => {
    it('returns empty array when topic has no concepts', async () => {
      getConceptsByTopicMock.mockResolvedValue([]);
      const result = await getUnapprovedQuestionsForTopic('nonexistent');
      expect(result).toEqual([]);
      expect(findManyMock).not.toHaveBeenCalled();
    });

    it('queries unapproved questions belonging to topic concepts', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c-1', title: 'Concept 1' },
        { id: 'c-2', title: 'Concept 2' },
      ]);

      findManyMock.mockResolvedValue([
        { id: 'q-1', conceptId: 'c-1', approved: false },
      ]);

      const result = await getUnapprovedQuestionsForTopic(
        'system-design',
        'INTERVIEW',
      );

      expect(result).toHaveLength(1);
      expect(findManyMock).toHaveBeenCalledWith({
        where: {
          conceptId: { in: ['c-1', 'c-2'] },
          approved: false,
          kind: 'INTERVIEW',
        },
        include: {
          concept: true,
        },
        orderBy: { createdAt: 'asc' },
      });
    });
  });

  describe('approveQuestion', () => {
    it('updates question approved status to true', async () => {
      updateMock.mockResolvedValue({ id: 'q-1', approved: true });

      const result = await approveQuestion('q-1');
      expect(result.approved).toBe(true);
      expect(updateMock).toHaveBeenCalledWith({
        where: { id: 'q-1' },
        data: { approved: true },
      });
    });
  });

  describe('rejectQuestion', () => {
    it('hard-deletes the question from the database', async () => {
      deleteMock.mockResolvedValue({ id: 'q-1' });

      await rejectQuestion('q-1');
      expect(deleteMock).toHaveBeenCalledWith({
        where: { id: 'q-1' },
      });
    });
  });

  describe('applyApprovalAction', () => {
    it('handles approve, reject, skip, and quit correctly', async () => {
      updateMock.mockResolvedValue({ id: 'q-1', approved: true });
      deleteMock.mockResolvedValue({ id: 'q-2' });

      expect(await applyApprovalAction('q-1', 'approve')).toBe('approved');
      expect(updateMock).toHaveBeenCalledWith({
        where: { id: 'q-1' },
        data: { approved: true },
      });

      expect(await applyApprovalAction('q-2', 'reject')).toBe('rejected');
      expect(deleteMock).toHaveBeenCalledWith({
        where: { id: 'q-2' },
      });

      expect(await applyApprovalAction('q-3', 'skip')).toBe('skipped');
      expect(await applyApprovalAction('q-4', 'quit')).toBe('quit');
    });
  });
});
