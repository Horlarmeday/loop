import { z } from 'zod';
import { prisma } from '@/lib/db';
import { TOPIC_IDS, type TopicId } from '@/lib/session/labels';
import type { Prisma } from '@prisma/client';

export type DbClient = Prisma.TransactionClient | typeof prisma;

export const activeTopicsSchema = z.array(z.enum(TOPIC_IDS));

export class ActiveTopicsError extends Error {
  readonly code: 'INVALID_TOPICS' | 'USER_NOT_FOUND';

  constructor(message: string, code: 'INVALID_TOPICS' | 'USER_NOT_FOUND') {
    super(message);
    this.name = 'ActiveTopicsError';
    this.code = code;
  }
}

/**
 * Returns the active topic IDs for a given user.
 * Returns empty array if the user has no active topics configured.
 */
export async function getUserActiveTopics(
  userId: string,
  db: DbClient = prisma,
): Promise<TopicId[]> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { activeTopics: true },
  });

  if (!user) {
    throw new ActiveTopicsError(`User "${userId}" not found`, 'USER_NOT_FOUND');
  }

  const validSet = new Set<string>(TOPIC_IDS);
  return (user.activeTopics ?? []).filter((id): id is TopicId =>
    validSet.has(id),
  );
}

/**
 * Sets and persists active topics for a user.
 * Deduplicates and validates topic IDs.
 */
export async function setUserActiveTopics(
  userId: string,
  topicIds: string[],
  db: DbClient = prisma,
): Promise<TopicId[]> {
  const uniqueIds = Array.from(new Set(topicIds));
  const parsed = activeTopicsSchema.safeParse(uniqueIds);
  if (!parsed.success) {
    throw new ActiveTopicsError(
      `Invalid active topic IDs: ${parsed.error.message}`,
      'INVALID_TOPICS',
    );
  }

  const updatedUser = await db.user.update({
    where: { id: userId },
    data: { activeTopics: parsed.data },
    select: { activeTopics: true },
  });

  return updatedUser.activeTopics as TopicId[];
}
