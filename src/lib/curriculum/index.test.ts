import { describe, expect, it, vi } from 'vitest';

const mockTopics = [
  { id: 'system-design', title: 'System Design' },
  { id: 'postgres', title: 'PostgreSQL' },
];

const mockConcepts = [
  {
    id: 'c1',
    topicId: 'system-design',
    title: 'Concept 1',
    summary: 'Summary 1',
    dependsOn: [],
    interviewW: 1.0,
  },
];

const findManyTopic = vi.fn().mockResolvedValue(mockTopics);
const findUniqueTopic = vi.fn().mockResolvedValue({
  ...mockTopics[0],
  concepts: mockConcepts,
});
const findManyConcept = vi.fn().mockResolvedValue(mockConcepts);
const findUniqueConcept = vi.fn().mockResolvedValue(mockConcepts[0]);

vi.mock('@/lib/db', () => ({
  prisma: {
    topic: {
      findMany: findManyTopic,
      findUnique: findUniqueTopic,
    },
    concept: {
      findMany: findManyConcept,
      findUnique: findUniqueConcept,
    },
  },
}));

const { getTopics, getTopic, getConceptsByTopic, getConcept, getAllConcepts } =
  await import('./index');

describe('curriculum runtime database queries', () => {
  it('getTopics fetches all topics ordered by title', async () => {
    const topics = await getTopics();
    expect(topics).toEqual(mockTopics);
    expect(findManyTopic).toHaveBeenCalledWith({ orderBy: { title: 'asc' } });
  });

  it('getTopic fetches a single topic including concepts', async () => {
    const topic = await getTopic('system-design');
    expect(topic).toEqual({ ...mockTopics[0], concepts: mockConcepts });
    expect(findUniqueTopic).toHaveBeenCalledWith({
      where: { id: 'system-design' },
      include: { concepts: { orderBy: { id: 'asc' } } },
    });
  });

  it('getConceptsByTopic fetches concepts for a topic', async () => {
    const concepts = await getConceptsByTopic('system-design');
    expect(concepts).toEqual(mockConcepts);
    expect(findManyConcept).toHaveBeenCalledWith({
      where: { topicId: 'system-design' },
      orderBy: { id: 'asc' },
    });
  });

  it('getConcept fetches a single concept by id', async () => {
    const concept = await getConcept('c1');
    expect(concept).toEqual(mockConcepts[0]);
    expect(findUniqueConcept).toHaveBeenCalledWith({
      where: { id: 'c1' },
    });
  });

  it('getAllConcepts fetches all concepts', async () => {
    const concepts = await getAllConcepts();
    expect(concepts).toEqual(mockConcepts);
    expect(findManyConcept).toHaveBeenCalledWith({
      orderBy: [{ topicId: 'asc' }, { id: 'asc' }],
    });
  });
});
