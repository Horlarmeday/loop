import { describe, expect, it, vi } from 'vitest';

const findUniqueUser = vi.fn();
const updateUser = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    user: {
      findUnique: findUniqueUser,
      update: updateUser,
    },
  },
}));

const {
  getUserActiveTopics,
  setUserActiveTopics,
  ActiveTopicsError,
  activeTopicsSchema,
} = await import('./active-topics');

describe('active-topics service', () => {
  it('validates topic IDs using activeTopicsSchema', () => {
    expect(
      activeTopicsSchema.safeParse(['system-design', 'postgres']).success,
    ).toBe(true);
    expect(
      activeTopicsSchema.safeParse(['invalid-topic']).success,
    ).toBe(false);
  });

  describe('getUserActiveTopics', () => {
    it('returns empty array when user has no active topics', async () => {
      findUniqueUser.mockResolvedValueOnce({ activeTopics: [] });

      const result = await getUserActiveTopics('user-1');
      expect(result).toEqual([]);
      expect(findUniqueUser).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: { activeTopics: true },
      });
    });

    it('returns valid active topic IDs', async () => {
      findUniqueUser.mockResolvedValueOnce({
        activeTopics: ['system-design', 'postgres', 'unknown-stale-id'],
      });

      const result = await getUserActiveTopics('user-1');
      expect(result).toEqual(['system-design', 'postgres']);
    });

    it('throws USER_NOT_FOUND if user does not exist', async () => {
      findUniqueUser.mockResolvedValueOnce(null);

      await expect(getUserActiveTopics('missing')).rejects.toThrow(
        ActiveTopicsError,
      );
    });
  });

  describe('setUserActiveTopics', () => {
    it('deduplicates and updates active topics', async () => {
      updateUser.mockResolvedValueOnce({
        activeTopics: ['system-design', 'postgres'],
      });

      const result = await setUserActiveTopics('user-1', [
        'system-design',
        'postgres',
        'system-design',
      ]);

      expect(result).toEqual(['system-design', 'postgres']);
      expect(updateUser).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { activeTopics: ['system-design', 'postgres'] },
        select: { activeTopics: true },
      });
    });

    it('throws INVALID_TOPICS for invalid topic IDs', async () => {
      await expect(
        setUserActiveTopics('user-1', ['system-design', 'invalid-topic']),
      ).rejects.toThrow(ActiveTopicsError);
    });
  });
});
