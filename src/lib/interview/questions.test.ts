import { describe, expect, it } from 'vitest';
import { authoredCurriculum } from '../curriculum/data';
import { DEFAULT_LIMITS_BY_LENGTH } from '../session/config';
import {
  SEED_QUESTIONS,
  SEED_TOPIC_IDS,
  getSeedQuestion,
  getNextSeedQuestion,
} from './questions';

describe('Seed Questions Bank (Issue #34)', () => {
  it('contains at least 4 authored questions for every seeded topic', () => {
    for (const topicId of SEED_TOPIC_IDS) {
      const questionsForTopic = SEED_QUESTIONS.filter(
        (q) => q.topicId === topicId,
      );
      expect(
        questionsForTopic.length,
        `Topic "${topicId}" must have at least 4 authored questions`,
      ).toBeGreaterThanOrEqual(4);
    }
  });

  it('contains exactly 24 authored questions across 6 topics (4 per topic)', () => {
    expect(SEED_QUESTIONS).toHaveLength(24);
    expect(SEED_TOPIC_IDS).toHaveLength(6);
  });

  it('sustains the longest configured session length (Deep) under full probing', () => {
    // Deep interview: turnCap 26, probeBudget 3.
    // Turns per question under full probe budget: 1 (ask) + 1 (ans) + 3 * 2 (probes) = 8 turns.
    // Questions needed = ceil(26 / 8) = 4 questions.
    const deepLimits = DEFAULT_LIMITS_BY_LENGTH.deep;
    const turnsPerQuestion = 2 + deepLimits.probeBudget * 2;
    const requiredQuestionsForDeep = Math.ceil(
      deepLimits.turnCap / turnsPerQuestion,
    );
    expect(requiredQuestionsForDeep).toBe(4);

    for (const topicId of SEED_TOPIC_IDS) {
      const topicQuestions = SEED_QUESTIONS.filter(
        (q) => q.topicId === topicId,
      );
      expect(
        topicQuestions.length,
        `Topic "${topicId}" cannot sustain Deep length (${deepLimits.turnCap} turns)`,
      ).toBeGreaterThanOrEqual(requiredQuestionsForDeep);
    }
  });

  it('ensures all question IDs are unique', () => {
    const ids = SEED_QUESTIONS.map((q) => q.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  it('ensures every question binds to a valid curriculum concept under the declared topic', () => {
    const conceptMap = new Map(
      authoredCurriculum.concepts.map((c) => [c.id, c]),
    );

    for (const q of SEED_QUESTIONS) {
      expect(
        conceptMap.has(q.conceptId),
        `Question "${q.id}" references unknown concept "${q.conceptId}"`,
      ).toBe(true);

      const concept = conceptMap.get(q.conceptId)!;
      expect(
        concept.topicId,
        `Question "${q.id}" declared topic "${q.topicId}" but concept "${q.conceptId}" belongs to "${concept.topicId}"`,
      ).toBe(q.topicId);
    }
  });

  it('ensures every question provides high-signal prompt, modelAnswer, focal points, and approved status', () => {
    for (const q of SEED_QUESTIONS) {
      expect(q.prompt.trim().length).toBeGreaterThan(30);
      expect(
        q.modelAnswer,
        `Question "${q.id}" is missing modelAnswer`,
      ).toBeDefined();
      expect(q.modelAnswer!.trim().length).toBeGreaterThan(50);
      expect(
        q.focalPoints,
        `Question "${q.id}" must have focalPoints`,
      ).toBeDefined();
      expect(q.focalPoints!.length).toBeGreaterThanOrEqual(2);
      expect(q.approved, `Question "${q.id}" must be approved`).toBe(true);
    }
  });

  it('resolves getSeedQuestion and getNextSeedQuestion correctly', () => {
    const q = getSeedQuestion('nodejs');
    expect(q.topicId).toBe('nodejs');

    const nextQ = getNextSeedQuestion('nodejs', [q.id]);
    expect(nextQ).not.toBeNull();
    expect(nextQ!.id).not.toBe(q.id);
    expect(nextQ!.topicId).toBe('nodejs');
  });
});
