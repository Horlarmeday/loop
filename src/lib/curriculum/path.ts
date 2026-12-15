import type { ConceptDefinition } from './types';

export interface LessonPathProficiency {
  conceptId?: string;
  score: number;
  assessed: boolean;
}

export type LessonPathProficiencies =
  | Map<string, { score: number; assessed: boolean }>
  | Array<{ conceptId: string; score: number; assessed: boolean }>;

export interface GetLessonPathOptions {
  maxConcepts?: number;
}

function toProficiencyMap(
  proficiencies: LessonPathProficiencies,
): Map<string, { score: number; assessed: boolean }> {
  if (proficiencies instanceof Map) {
    return proficiencies;
  }
  const map = new Map<string, { score: number; assessed: boolean }>();
  for (const entry of proficiencies) {
    map.set(entry.conceptId, {
      score: entry.score,
      assessed: entry.assessed,
    });
  }
  return map;
}

/**
 * Computes transitive ancestors for every concept in the full graph so
 * prerequisite ordering survives when intermediate concepts are excluded
 * (e.g., strong or unassessed nodes filtered out of the selected set).
 */
function buildTransitiveAncestors(
  concepts: ConceptDefinition[],
): Map<string, Set<string>> {
  const byId = new Map<string, ConceptDefinition>();
  for (const c of concepts) {
    byId.set(c.id, c);
  }

  const memo = new Map<string, Set<string>>();

  function collect(id: string, visiting: Set<string>): Set<string> {
    const cached = memo.get(id);
    if (cached) return cached;

    const ancestors = new Set<string>();
    const concept = byId.get(id);
    if (!concept || visiting.has(id)) {
      return ancestors;
    }

    visiting.add(id);
    for (const depId of concept.dependsOn) {
      if (byId.has(depId)) {
        ancestors.add(depId);
        for (const trans of collect(depId, visiting)) {
          ancestors.add(trans);
        }
      }
    }
    visiting.delete(id);

    memo.set(id, ancestors);
    return ancestors;
  }

  for (const c of concepts) {
    collect(c.id, new Set());
  }

  return memo;
}

/**
 * Plans a lesson path over assessed concepts in a topic, targeting the
 * user's lowest-scoring assessed concepts while respecting direct and
 * transitive `dependsOn` ordering.
 *
 * Rules (ADR-0002 / Issue #8 / Issue #22):
 * - Unassessed concepts (`assessed !== true`) are strictly excluded.
 *   Unknown is not a low score; returns `[]` if 0 concepts are assessed.
 * - Selects up to `maxConcepts` lowest-scoring assessed concepts first
 *   (tie-breaking by `interviewW desc, id asc`), so strong prerequisites
 *   never crowd out weak leaves.
 * - Orders the selected concepts topologically using Kahn's algorithm over
 *   the induced transitive `dependsOn` relation, prioritizing nodes that
 *   unlock the lowest-scoring subtree (`minSubtreeScore asc`).
 */
export function getLessonPath(
  concepts: ConceptDefinition[],
  proficiencies: LessonPathProficiencies,
  opts?: GetLessonPathOptions,
): ConceptDefinition[] {
  if (concepts.length === 0) {
    return [];
  }

  const maxConcepts = opts?.maxConcepts;
  if (maxConcepts !== undefined && maxConcepts <= 0) {
    return [];
  }

  const profMap = toProficiencyMap(proficiencies);

  const assessedConcepts: Array<{
    concept: ConceptDefinition;
    score: number;
  }> = [];

  for (const c of concepts) {
    const prof = profMap.get(c.id);
    if (prof && prof.assessed) {
      assessedConcepts.push({ concept: c, score: prof.score });
    }
  }

  if (assessedConcepts.length === 0) {
    return [];
  }

  // Pick the lowest-scoring assessed concepts first
  const rankedByNeed = [...assessedConcepts].sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (a.concept.interviewW !== b.concept.interviewW) {
      return b.concept.interviewW - a.concept.interviewW;
    }
    return a.concept.id.localeCompare(b.concept.id);
  });

  const selectedEntries =
    maxConcepts !== undefined
      ? rankedByNeed.slice(0, maxConcepts)
      : rankedByNeed;

  const selectedIds = new Set(selectedEntries.map((e) => e.concept.id));
  const selectedScore = new Map(
    selectedEntries.map((e) => [e.concept.id, e.score]),
  );
  const selectedConcept = new Map(
    selectedEntries.map((e) => [e.concept.id, e.concept]),
  );

  // Build induced DAG over selectedIds using transitive ancestors from the full graph
  const transitiveAncestors = buildTransitiveAncestors(concepts);
  const dependents = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const id of selectedIds) {
    dependents.set(id, []);
    inDegree.set(id, 0);
  }

  for (const id of selectedIds) {
    const ancestors = transitiveAncestors.get(id);
    if (!ancestors) continue;
    for (const ancId of ancestors) {
      if (selectedIds.has(ancId)) {
        dependents.get(ancId)!.push(id);
        inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
      }
    }
  }

  // Compute minSubtreeScore(u) = min score across u and all selected descendants of u
  const minSubtreeScore = new Map<string, number>();
  for (const id of selectedIds) {
    let minScore = selectedScore.get(id)!;
    const stack = [...(dependents.get(id) ?? [])];
    const visited = new Set<string>();
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      const s = selectedScore.get(curr)!;
      if (s < minScore) {
        minScore = s;
      }
      for (const nextDep of dependents.get(curr) ?? []) {
        stack.push(nextDep);
      }
    }
    minSubtreeScore.set(id, minScore);
  }

  // Kahn's topological sort with deterministic lowest-subtree priority
  const ready: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      ready.push(id);
    }
  }

  const compareReady = (aId: string, bId: string): number => {
    const minA = minSubtreeScore.get(aId)!;
    const minB = minSubtreeScore.get(bId)!;
    if (minA !== minB) return minA - minB;

    const scoreA = selectedScore.get(aId)!;
    const scoreB = selectedScore.get(bId)!;
    if (scoreA !== scoreB) return scoreA - scoreB;

    const cA = selectedConcept.get(aId)!;
    const cB = selectedConcept.get(bId)!;
    if (cA.interviewW !== cB.interviewW) {
      return cB.interviewW - cA.interviewW;
    }

    return aId.localeCompare(bId);
  };

  const ordered: ConceptDefinition[] = [];
  while (ready.length > 0) {
    ready.sort(compareReady);
    const currentId = ready.shift()!;
    ordered.push(selectedConcept.get(currentId)!);

    for (const depId of dependents.get(currentId) ?? []) {
      const nextDeg = (inDegree.get(depId) ?? 0) - 1;
      inDegree.set(depId, nextDeg);
      if (nextDeg === 0) {
        ready.push(depId);
      }
    }
  }

  // Defensive fallback if an unvalidated graph contained a cycle
  if (ordered.length < selectedEntries.length) {
    const placed = new Set(ordered.map((c) => c.id));
    for (const entry of selectedEntries) {
      if (!placed.has(entry.concept.id)) {
        ordered.push(entry.concept);
      }
    }
  }

  return ordered;
}

export const getPath = getLessonPath;

/**
 * Selects foundational root-first concepts in topological `dependsOn` order
 * when a topic has zero assessed concepts (used as the lesson-start fallback
 * so a new user can take an EXPLAIN-first foundational lesson without
 * conflating unassessed concepts with low scores in `getLessonPath`).
 */
export function getFallbackRootPath(
  concepts: ConceptDefinition[],
  opts?: GetLessonPathOptions,
): ConceptDefinition[] {
  if (concepts.length === 0) {
    return [];
  }

  const maxConcepts = opts?.maxConcepts;
  if (maxConcepts !== undefined && maxConcepts <= 0) {
    return [];
  }

  const byId = new Map<string, ConceptDefinition>();
  const dependents = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const c of concepts) {
    byId.set(c.id, c);
    dependents.set(c.id, []);
    inDegree.set(c.id, 0);
  }

  for (const c of concepts) {
    for (const depId of c.dependsOn) {
      if (byId.has(depId)) {
        dependents.get(depId)!.push(c.id);
        inDegree.set(c.id, (inDegree.get(c.id) ?? 0) + 1);
      }
    }
  }

  const ready: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      ready.push(id);
    }
  }

  const compareReady = (aId: string, bId: string): number => {
    const a = byId.get(aId)!;
    const b = byId.get(bId)!;
    if (a.dependsOn.length !== b.dependsOn.length) {
      return a.dependsOn.length - b.dependsOn.length;
    }
    if (a.interviewW !== b.interviewW) {
      return b.interviewW - a.interviewW;
    }
    return aId.localeCompare(bId);
  };

  const ordered: ConceptDefinition[] = [];
  while (ready.length > 0) {
    ready.sort(compareReady);
    const id = ready.shift()!;
    ordered.push(byId.get(id)!);
    if (maxConcepts !== undefined && ordered.length >= maxConcepts) {
      return ordered;
    }
    for (const depId of dependents.get(id) ?? []) {
      const nextDeg = (inDegree.get(depId) ?? 0) - 1;
      inDegree.set(depId, nextDeg);
      if (nextDeg === 0) {
        ready.push(depId);
      }
    }
  }

  return ordered;
}
