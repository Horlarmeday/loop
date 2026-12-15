import { prisma } from '../db';
import type { Concept, Topic } from '@prisma/client';

export * from './types';
export * from './validate';
export * from './active-topics';
export * from './path';

/**
 * Reads all topics from the database.
 */
export async function getTopics(): Promise<Topic[]> {
  return prisma.topic.findMany({
    orderBy: { title: 'asc' },
  });
}

/**
 * Reads a single topic including its concepts by topic id.
 */
export async function getTopic(
  id: string,
): Promise<(Topic & { concepts: Concept[] }) | null> {
  return prisma.topic.findUnique({
    where: { id },
    include: {
      concepts: {
        orderBy: { id: 'asc' },
      },
    },
  });
}

/**
 * Reads all concepts for a specific topic from the database.
 */
export async function getConceptsByTopic(topicId: string): Promise<Concept[]> {
  return prisma.concept.findMany({
    where: { topicId },
    orderBy: { id: 'asc' },
  });
}

/**
 * Reads a single concept by concept id.
 */
export async function getConcept(id: string): Promise<Concept | null> {
  return prisma.concept.findUnique({
    where: { id },
  });
}

/**
 * Reads all concepts across all topics from the database.
 */
export async function getAllConcepts(): Promise<Concept[]> {
  return prisma.concept.findMany({
    orderBy: [{ topicId: 'asc' }, { id: 'asc' }],
  });
}
