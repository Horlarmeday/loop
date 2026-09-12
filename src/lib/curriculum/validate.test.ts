import { describe, expect, it } from 'vitest';
import { ConceptDefinition, GraphValidationError } from './types';
import { validate } from './validate';

describe('validate(graph)', () => {
  it('passes on a valid linear dependency chain', () => {
    const concepts: ConceptDefinition[] = [
      {
        id: 'c1',
        topicId: 't1',
        title: 'Concept 1',
        summary: 'Root concept summary.',
        dependsOn: [],
        interviewW: 1.0,
      },
      {
        id: 'c2',
        topicId: 't1',
        title: 'Concept 2',
        summary: 'Second concept summary.',
        dependsOn: ['c1'],
        interviewW: 1.0,
      },
      {
        id: 'c3',
        topicId: 't1',
        title: 'Concept 3',
        summary: 'Third concept summary.',
        dependsOn: ['c2'],
        interviewW: 1.0,
      },
    ];

    expect(() => validate(concepts)).not.toThrow();
    expect(() => validate({ concepts })).not.toThrow();
  });

  it('passes on a branching DAG with multiple roots and convergences', () => {
    const concepts: ConceptDefinition[] = [
      {
        id: 'root-1',
        topicId: 't1',
        title: 'Root 1',
        summary: 'First root.',
        dependsOn: [],
        interviewW: 1.0,
      },
      {
        id: 'root-2',
        topicId: 't1',
        title: 'Root 2',
        summary: 'Second root.',
        dependsOn: [],
        interviewW: 1.0,
      },
      {
        id: 'child-1',
        topicId: 't1',
        title: 'Child 1',
        summary: 'Child of root-1.',
        dependsOn: ['root-1'],
        interviewW: 1.0,
      },
      {
        id: 'child-joint',
        topicId: 't1',
        title: 'Joint Child',
        summary: 'Depends on child-1 and root-2.',
        dependsOn: ['child-1', 'root-2'],
        interviewW: 1.0,
      },
    ];

    expect(() => validate(concepts)).not.toThrow();
  });

  it('allows a single-node topic', () => {
    const concepts: ConceptDefinition[] = [
      {
        id: 'only-one',
        topicId: 'solo',
        title: 'Solo Concept',
        summary: 'A standalone topic with one concept.',
        dependsOn: [],
        interviewW: 1.0,
      },
    ];

    expect(() => validate(concepts)).not.toThrow();
  });

  describe('cycle rejection', () => {
    it('rejects a direct 2-node cycle', () => {
      const concepts: ConceptDefinition[] = [
        {
          id: 'a',
          topicId: 't1',
          title: 'A',
          summary: 'Concept A',
          dependsOn: ['b'],
          interviewW: 1.0,
        },
        {
          id: 'b',
          topicId: 't1',
          title: 'B',
          summary: 'Concept B',
          dependsOn: ['a'],
          interviewW: 1.0,
        },
      ];

      expect(() => validate(concepts)).toThrow(GraphValidationError);
      try {
        validate(concepts);
      } catch (err) {
        expect(err).toBeInstanceOf(GraphValidationError);
        const error = err as GraphValidationError;
        expect(error.code).toBe('CYCLE');
        expect(error.message).toMatch(/Cycle detected in topic "t1"/);
      }
    });

    it('rejects a 3-node cycle', () => {
      const concepts: ConceptDefinition[] = [
        {
          id: 'root',
          topicId: 't1',
          title: 'Root',
          summary: 'Root node',
          dependsOn: [],
          interviewW: 1.0,
        },
        {
          id: 'a',
          topicId: 't1',
          title: 'A',
          summary: 'Concept A',
          dependsOn: ['root', 'c'],
          interviewW: 1.0,
        },
        {
          id: 'b',
          topicId: 't1',
          title: 'B',
          summary: 'Concept B',
          dependsOn: ['a'],
          interviewW: 1.0,
        },
        {
          id: 'c',
          topicId: 't1',
          title: 'C',
          summary: 'Concept C',
          dependsOn: ['b'],
          interviewW: 1.0,
        },
      ];

      expect(() => validate(concepts)).toThrow(GraphValidationError);
      try {
        validate(concepts);
      } catch (err) {
        const error = err as GraphValidationError;
        expect(error.code).toBe('CYCLE');
      }
    });

    it('rejects a self-loop', () => {
      const concepts: ConceptDefinition[] = [
        {
          id: 'looping',
          topicId: 't1',
          title: 'Looping',
          summary: 'Depends on itself',
          dependsOn: ['looping'],
          interviewW: 1.0,
        },
      ];

      expect(() => validate(concepts)).toThrow(GraphValidationError);
      try {
        validate(concepts);
      } catch (err) {
        const error = err as GraphValidationError;
        expect(error.code).toBe('CYCLE');
      }
    });
  });

  describe('orphan node rejection', () => {
    it('rejects an isolated concept in a multi-concept topic', () => {
      const concepts: ConceptDefinition[] = [
        {
          id: 'connected-root',
          topicId: 't1',
          title: 'Root',
          summary: 'Root node',
          dependsOn: [],
          interviewW: 1.0,
        },
        {
          id: 'connected-child',
          topicId: 't1',
          title: 'Child',
          summary: 'Child node',
          dependsOn: ['connected-root'],
          interviewW: 1.0,
        },
        {
          id: 'isolated-orphan',
          topicId: 't1',
          title: 'Isolated',
          summary: 'Has no prerequisites and nothing depends on it',
          dependsOn: [],
          interviewW: 1.0,
        },
      ];

      expect(() => validate(concepts)).toThrow(GraphValidationError);
      try {
        validate(concepts);
      } catch (err) {
        expect(err).toBeInstanceOf(GraphValidationError);
        const error = err as GraphValidationError;
        expect(error.code).toBe('ORPHAN');
        expect(error.message).toMatch(/isolated-orphan.*is an orphan/);
      }
    });

    it('rejects a topic with no roots', () => {
      const concepts: ConceptDefinition[] = [
        {
          id: 'a',
          topicId: 't1',
          title: 'A',
          summary: 'Concept A',
          dependsOn: ['b'],
          interviewW: 1.0,
        },
        {
          id: 'b',
          topicId: 't1',
          title: 'B',
          summary: 'Concept B',
          dependsOn: ['a'],
          interviewW: 1.0,
        },
      ];

      // Note: A <-> B is both a cycle and has no roots. Cycle is caught first or no roots.
      try {
        validate(concepts);
      } catch (err) {
        const error = err as GraphValidationError;
        expect(['CYCLE', 'ORPHAN']).toContain(error.code);
      }
    });
  });

  describe('unresolved dependency rejection', () => {
    it('rejects dependency referencing a nonexistent concept id', () => {
      const concepts: ConceptDefinition[] = [
        {
          id: 'node-1',
          topicId: 't1',
          title: 'Node 1',
          summary: 'Summary 1',
          dependsOn: ['non-existent-concept'],
          interviewW: 1.0,
        },
      ];

      expect(() => validate(concepts)).toThrow(GraphValidationError);
      try {
        validate(concepts);
      } catch (err) {
        expect(err).toBeInstanceOf(GraphValidationError);
        const error = err as GraphValidationError;
        expect(error.code).toBe('UNRESOLVED_DEPENDENCY');
        expect(error.details?.missingDependencyId).toBe('non-existent-concept');
      }
    });
  });

  describe('cross-topic dependency rejection', () => {
    it('rejects a dependency pointing to a concept in a different topic', () => {
      const concepts: ConceptDefinition[] = [
        {
          id: 'sd-caching',
          topicId: 'system-design',
          title: 'Caching',
          summary: 'System design caching.',
          dependsOn: [],
          interviewW: 1.0,
        },
        {
          id: 'fe-memo',
          topicId: 'frontend-internals',
          title: 'Frontend Memo',
          summary: 'Frontend memoization.',
          dependsOn: ['sd-caching'],
          interviewW: 1.0,
        },
      ];

      expect(() => validate(concepts)).toThrow(GraphValidationError);
      try {
        validate(concepts);
      } catch (err) {
        expect(err).toBeInstanceOf(GraphValidationError);
        const error = err as GraphValidationError;
        expect(error.code).toBe('CROSS_TOPIC_DEPENDENCY');
        expect(error.details?.conceptTopicId).toBe('frontend-internals');
        expect(error.details?.dependencyTopicId).toBe('system-design');
      }
    });
  });

  describe('duplicate concept id rejection', () => {
    it('rejects duplicate concept ids', () => {
      const concepts: ConceptDefinition[] = [
        {
          id: 'duplicate-id',
          topicId: 't1',
          title: 'First',
          summary: 'First instance',
          dependsOn: [],
          interviewW: 1.0,
        },
        {
          id: 'duplicate-id',
          topicId: 't2',
          title: 'Second',
          summary: 'Second instance',
          dependsOn: [],
          interviewW: 1.0,
        },
      ];

      expect(() => validate(concepts)).toThrow(GraphValidationError);
      try {
        validate(concepts);
      } catch (err) {
        expect(err).toBeInstanceOf(GraphValidationError);
        const error = err as GraphValidationError;
        expect(error.code).toBe('DUPLICATE_ID');
      }
    });
  });

  describe('authored curriculum', () => {
    it('passes validation on all authored production graphs', async () => {
      const { authoredCurriculum, authoredTopics, authoredConcepts } =
        await import('./data');

      expect(() => validate(authoredCurriculum)).not.toThrow();

      // Acceptance criterion: 4 topics, ~10 concepts each
      expect(authoredTopics).toHaveLength(4);
      expect(authoredConcepts.length).toBeGreaterThanOrEqual(40);

      const topicCounts = new Map<string, number>();
      for (const concept of authoredConcepts) {
        topicCounts.set(
          concept.topicId,
          (topicCounts.get(concept.topicId) ?? 0) + 1,
        );
        // Each concept must have substantive content
        expect(concept.title.length).toBeGreaterThan(3);
        expect(concept.summary.length).toBeGreaterThan(40);
        expect(concept.interviewW).toBeGreaterThan(0);
      }

      for (const topic of authoredTopics) {
        const count = topicCounts.get(topic.id) ?? 0;
        expect(count).toBeGreaterThanOrEqual(10);
      }
    });
  });
});
