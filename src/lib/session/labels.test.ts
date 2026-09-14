import { describe, expect, it } from 'vitest';
import { SEED_TOPIC_IDS } from '@/lib/interview/questions';
import {
  LENGTH_LABELS,
  PRACTICE_COST,
  STYLE_LABELS,
  TOPIC_IDS,
  TOPIC_LABELS,
  topicLabel,
} from './labels';
import { SESSION_LENGTHS, SESSION_STYLES } from './config';

describe('session labels', () => {
  // The guarantee TOPIC_IDS cannot get from the type system: SEED_TOPIC_IDS is
  // [string, ...string[]], so a topic added to the question bank without a label
  // would otherwise reach the doorway as a raw id.
  it('labels exactly the topics the question bank seeds', () => {
    expect([...TOPIC_IDS].sort()).toEqual([...SEED_TOPIC_IDS].sort());
  });

  it('labels every style and length the config schema accepts', () => {
    expect(Object.keys(STYLE_LABELS).sort()).toEqual(
      [...SESSION_STYLES].sort(),
    );
    expect(Object.keys(LENGTH_LABELS).sort()).toEqual(
      [...SESSION_LENGTHS].sort(),
    );
  });

  it('gives every topic a label that is not just the id', () => {
    for (const id of TOPIC_IDS) {
      expect(TOPIC_LABELS[id]).toBeTruthy();
      expect(TOPIC_LABELS[id]).not.toBe(id);
    }
  });

  it('falls back to the raw value rather than rendering nothing', () => {
    expect(topicLabel('quantum-computing')).toBe('quantum-computing');
  });

  // The doorway promises this and the room must honour it; they had drifted.
  it('states the practice cost once', () => {
    expect(PRACTICE_COST).toBe('Excluded from the Readiness Verdict');
  });
});
