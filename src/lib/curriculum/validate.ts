import {
  ConceptDefinition,
  CurriculumGraph,
  GraphValidationError,
} from './types';

/**
 * Validates a curriculum graph for structural soundness.
 *
 * Enforces:
 * 1. Concept ID uniqueness across the graph.
 * 2. Unresolved dependencies: every ID in `dependsOn` must exist in the graph.
 * 3. Cross-topic boundaries: prerequisites must belong to the same topic.
 * 4. Acyclic structure: no cycles in `dependsOn` edges.
 * 5. No orphan nodes:
 *    - In multi-concept topics, no isolated concepts (0 dependencies and 0 dependents).
 *    - Every concept must be reachable along dependency edges from at least one root concept.
 *
 * @throws GraphValidationError on any structural defect
 */
export function validate(graph: CurriculumGraph | ConceptDefinition[]): void {
  const concepts: ConceptDefinition[] = Array.isArray(graph)
    ? graph
    : graph.concepts;

  // 1. Uniqueness of Concept IDs
  const conceptMap = new Map<string, ConceptDefinition>();
  for (const concept of concepts) {
    if (conceptMap.has(concept.id)) {
      throw new GraphValidationError(
        'DUPLICATE_ID',
        `Duplicate concept id "${concept.id}" found in graph`,
        { conceptId: concept.id },
      );
    }
    conceptMap.set(concept.id, concept);
  }

  // 2. Unresolved dependencies & 3. Cross-topic dependencies
  for (const concept of concepts) {
    for (const depId of concept.dependsOn) {
      const dep = conceptMap.get(depId);
      if (!dep) {
        throw new GraphValidationError(
          'UNRESOLVED_DEPENDENCY',
          `Concept "${concept.id}" depends on non-existent concept "${depId}"`,
          { conceptId: concept.id, missingDependencyId: depId },
        );
      }

      if (dep.topicId !== concept.topicId) {
        throw new GraphValidationError(
          'CROSS_TOPIC_DEPENDENCY',
          `Concept "${concept.id}" (topic: ${concept.topicId}) cannot depend on "${depId}" from different topic "${dep.topicId}"`,
          {
            conceptId: concept.id,
            conceptTopicId: concept.topicId,
            dependencyId: depId,
            dependencyTopicId: dep.topicId,
          },
        );
      }
    }
  }

  // Group concepts by topicId for cycle & reachability checks
  const topicMap = new Map<string, ConceptDefinition[]>();
  for (const concept of concepts) {
    const list = topicMap.get(concept.topicId) ?? [];
    list.push(concept);
    topicMap.set(concept.topicId, list);
  }

  for (const [topicId, topicConcepts] of topicMap.entries()) {
    // 4. Cycle detection using DFS
    // Edge direction: u -> v means u depends on v (v must precede u)
    const state = new Map<string, 'unvisited' | 'visiting' | 'visited'>();
    for (const c of topicConcepts) {
      state.set(c.id, 'unvisited');
    }

    const pathStack: string[] = [];

    function checkCycle(currentId: string): void {
      state.set(currentId, 'visiting');
      pathStack.push(currentId);

      const current = conceptMap.get(currentId)!;
      for (const prereqId of current.dependsOn) {
        const prereqState = state.get(prereqId);
        if (prereqState === 'visiting') {
          const cycleStartIdx = pathStack.indexOf(prereqId);
          const cyclePath = [...pathStack.slice(cycleStartIdx), prereqId];
          throw new GraphValidationError(
            'CYCLE',
            `Cycle detected in topic "${topicId}": ${cyclePath.join(' -> ')}`,
            { topicId, cycle: cyclePath },
          );
        }
        if (prereqState === 'unvisited') {
          checkCycle(prereqId);
        }
      }

      pathStack.pop();
      state.set(currentId, 'visited');
    }

    for (const c of topicConcepts) {
      if (state.get(c.id) === 'unvisited') {
        checkCycle(c.id);
      }
    }

    // 5. Orphan & Reachability validation
    const roots = topicConcepts.filter((c) => c.dependsOn.length === 0);

    if (topicConcepts.length > 0 && roots.length === 0) {
      throw new GraphValidationError(
        'ORPHAN',
        `Topic "${topicId}" has no root concepts (concepts with empty dependsOn)`,
        { topicId },
      );
    }

    // Forward dependents: prereqId -> dependent concept IDs
    const forwardEdges = new Map<string, string[]>();
    for (const c of topicConcepts) {
      forwardEdges.set(c.id, []);
    }
    for (const c of topicConcepts) {
      for (const depId of c.dependsOn) {
        forwardEdges.get(depId)?.push(c.id);
      }
    }

    // In a multi-concept topic, detect isolated nodes (0 prerequisites and 0 dependents)
    if (topicConcepts.length > 1) {
      for (const c of topicConcepts) {
        const dependents = forwardEdges.get(c.id) ?? [];
        if (c.dependsOn.length === 0 && dependents.length === 0) {
          throw new GraphValidationError(
            'ORPHAN',
            `Concept "${c.id}" in topic "${topicId}" is an orphan: it has no prerequisites and no other concepts depend on it`,
            { conceptId: c.id, topicId },
          );
        }
      }
    }

    // Verify all concepts are reachable by forward traversal from at least one root
    const reachableFromRoots = new Set<string>();
    const queue: string[] = roots.map((r) => r.id);
    for (const rootId of queue) {
      reachableFromRoots.add(rootId);
    }

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const dependents = forwardEdges.get(currentId) ?? [];
      for (const depId of dependents) {
        if (!reachableFromRoots.has(depId)) {
          reachableFromRoots.add(depId);
          queue.push(depId);
        }
      }
    }

    for (const c of topicConcepts) {
      if (!reachableFromRoots.has(c.id)) {
        throw new GraphValidationError(
          'ORPHAN',
          `Concept "${c.id}" in topic "${topicId}" is unreachable from any root concept`,
          { conceptId: c.id, topicId },
        );
      }
    }
  }
}
