import { describe, expect, it } from 'vitest';
import { systemDesignConcepts } from './data/system-design';
import { getFallbackRootPath, getLessonPath, getPath } from './path';
import type { ConceptDefinition } from './types';

function makeConcept(
  id: string,
  dependsOn: string[] = [],
  interviewW = 1.0,
): ConceptDefinition {
  return {
    id,
    topicId: 'system-design',
    title: id,
    summary: `Summary for ${id}`,
    dependsOn,
    interviewW,
  };
}

describe('getLessonPath (Tier-1)', () => {
  it('exports getPath as an alias for getLessonPath', () => {
    expect(getPath).toBe(getLessonPath);
  });

  it('routes a known weak concept into the resulting path (core PRD planner test)', () => {
    const proficiencies = new Map<string, { score: number; assessed: boolean }>(
      [
        ['sd-framework', { score: 85, assessed: true }],
        ['api-design', { score: 80, assessed: true }],
        ['caching-basics', { score: 75, assessed: true }],
        ['cache-invalidation', { score: 28, assessed: true }],
      ],
    );

    const path = getLessonPath(systemDesignConcepts, proficiencies, {
      maxConcepts: 3,
    });

    expect(path.map((c) => c.id)).toContain('cache-invalidation');
    expect(path.map((c) => c.id)).toEqual([
      'caching-basics',
      'cache-invalidation',
      'api-design',
    ]);
  });

  it('strictly excludes unassessed concepts even when their default score is low', () => {
    const concepts = [
      makeConcept('root', []),
      makeConcept('mid', ['root']),
      makeConcept('leaf', ['mid']),
    ];

    const path = getLessonPath(concepts, [
      { conceptId: 'root', score: 0, assessed: false },
      { conceptId: 'mid', score: 72, assessed: true },
      { conceptId: 'leaf', score: 50, assessed: false },
    ]);

    expect(path.map((c) => c.id)).toEqual(['mid']);
  });

  it('returns an empty path when zero concepts are assessed', () => {
    const concepts = [makeConcept('root', []), makeConcept('child', ['root'])];
    const path = getLessonPath(concepts, [
      { conceptId: 'root', score: 10, assessed: false },
      { conceptId: 'child', score: 50, assessed: false },
    ]);

    expect(path).toEqual([]);
  });

  it('orders selected concepts respecting direct dependsOn edges even when the dependent has a lower score', () => {
    const proficiencies = new Map<string, { score: number; assessed: boolean }>(
      [
        ['caching-basics', { score: 65, assessed: true }],
        ['cache-invalidation', { score: 45, assessed: true }],
        ['cache-stampede', { score: 25, assessed: true }],
      ],
    );

    const path = getLessonPath(systemDesignConcepts, proficiencies, {
      maxConcepts: 3,
    });

    expect(path.map((c) => c.id)).toEqual([
      'caching-basics',
      'cache-invalidation',
      'cache-stampede',
    ]);
  });

  it('preserves transitive dependsOn ordering when an intermediate concept is strong and excluded', () => {
    // sd-framework (45) -> caching-basics (88, excluded by maxConcepts=2) -> cache-stampede (20)
    const proficiencies = new Map<string, { score: number; assessed: boolean }>(
      [
        ['sd-framework', { score: 45, assessed: true }],
        ['caching-basics', { score: 88, assessed: true }],
        ['cache-invalidation', { score: 82, assessed: true }],
        ['cache-stampede', { score: 20, assessed: true }],
      ],
    );

    const path = getLessonPath(systemDesignConcepts, proficiencies, {
      maxConcepts: 2,
    });

    expect(path.map((c) => c.id)).toEqual(['sd-framework', 'cache-stampede']);
  });

  it('does not let a strong root displace weak leaves when maxConcepts is small', () => {
    const proficiencies = new Map<string, { score: number; assessed: boolean }>(
      [
        ['sd-framework', { score: 92, assessed: true }],
        ['cache-invalidation', { score: 35, assessed: true }],
        ['cache-stampede', { score: 22, assessed: true }],
      ],
    );

    const path = getLessonPath(systemDesignConcepts, proficiencies, {
      maxConcepts: 2,
    });

    expect(path.map((c) => c.id)).toEqual([
      'cache-invalidation',
      'cache-stampede',
    ]);
  });

  it('prioritizes prerequisites that unlock the lowest-scoring subtree', () => {
    const concepts = [
      makeConcept('branch-a-root', []),
      makeConcept('branch-a-leaf', ['branch-a-root']),
      makeConcept('branch-b-root', []),
    ];

    // branch-a-root (60) unlocks branch-a-leaf (15), whereas branch-b-root (40) has no weaker leaf
    const proficiencies = [
      { conceptId: 'branch-a-root', score: 60, assessed: true },
      { conceptId: 'branch-a-leaf', score: 15, assessed: true },
      { conceptId: 'branch-b-root', score: 40, assessed: true },
    ];

    const path = getLessonPath(concepts, proficiencies);

    expect(path.map((c) => c.id)).toEqual([
      'branch-a-root',
      'branch-a-leaf',
      'branch-b-root',
    ]);
  });

  it('returns [] for empty concepts or maxConcepts <= 0', () => {
    expect(getLessonPath([], [])).toEqual([]);
    expect(
      getLessonPath(
        systemDesignConcepts,
        [{ conceptId: 'sd-framework', score: 30, assessed: true }],
        { maxConcepts: 0 },
      ),
    ).toEqual([]);
  });
});

describe('getFallbackRootPath (Tier-1)', () => {
  it('selects root-first concepts in topological dependsOn order for unassessed topics', () => {
    const path = getFallbackRootPath(systemDesignConcepts, {
      maxConcepts: 3,
    });

    expect(path).toHaveLength(3);
    expect(path[0].id).toBe('sd-framework');
    // Subsequent concepts must depend only on already-scheduled concepts
    const seen = new Set<string>();
    for (const c of path) {
      for (const dep of c.dependsOn) {
        expect(seen.has(dep)).toBe(true);
      }
      seen.add(c.id);
    }
  });
});
