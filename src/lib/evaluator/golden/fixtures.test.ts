import { describe, expect, it } from 'vitest';
import { authoredConcepts, authoredTopics } from '@/lib/curriculum/data';
import type { TopicId } from '@/lib/session/labels';
import { QUALITY_OVERALL_BANDS } from './bands';
import { getGoldenFixturesByTopic, goldenFixtures } from './fixtures';

describe('Golden Transcript Fixtures (Tier-1)', () => {
  it('covers every authored topic with exactly strong, mediocre, and weak fixtures', () => {
    expect(goldenFixtures.length).toBe(authoredTopics.length * 3);

    for (const topic of authoredTopics) {
      const topicFixtures = getGoldenFixturesByTopic(topic.id as TopicId);
      expect(topicFixtures).toHaveLength(3);

      const qualities = topicFixtures.map((f) => f.quality).sort();
      expect(qualities).toEqual(['mediocre', 'strong', 'weak']);
    }
  });

  it('uses unique fixture IDs and matches canonical quality score bands', () => {
    const ids = goldenFixtures.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const fixture of goldenFixtures) {
      expect(fixture.title.trim().length).toBeGreaterThan(0);
      expect(fixture.rationale.trim().length).toBeGreaterThan(0);
      expect(fixture.expectedOverallBand).toEqual(
        QUALITY_OVERALL_BANDS[fixture.quality],
      );
    }
  });

  it('contains well-formed alternating multi-turn transcripts starting with Interviewer', () => {
    for (const fixture of goldenFixtures) {
      expect(fixture.transcript.length).toBeGreaterThanOrEqual(4);
      expect(fixture.transcript[0].role).toBe('assistant');

      for (let i = 0; i < fixture.transcript.length; i++) {
        const turn = fixture.transcript[i];
        const expectedRole = i % 2 === 0 ? 'assistant' : 'user';
        expect(turn.role).toBe(expectedRole);
        expect(turn.content.trim().length).toBeGreaterThan(20);
      }
    }
  });

  it('references only valid in-topic concept IDs for expected strengths and gaps', () => {
    const conceptsByTopic = new Map<string, Set<string>>();
    for (const topic of authoredTopics) {
      conceptsByTopic.set(
        topic.id,
        new Set(
          authoredConcepts
            .filter((c) => c.topicId === topic.id)
            .map((c) => c.id),
        ),
      );
    }

    for (const fixture of goldenFixtures) {
      const validIds = conceptsByTopic.get(fixture.topicId)!;
      expect(validIds).toBeDefined();

      if (fixture.quality === 'strong') {
        expect(fixture.expectedStrengthConceptIds.length).toBeGreaterThan(0);
      }
      if (fixture.quality === 'weak') {
        expect(fixture.expectedGapConceptIds.length).toBeGreaterThan(0);
      }

      for (const id of fixture.expectedStrengthConceptIds) {
        expect(validIds.has(id)).toBe(true);
      }
      for (const id of fixture.expectedGapConceptIds) {
        expect(validIds.has(id)).toBe(true);
      }
    }
  });
});
