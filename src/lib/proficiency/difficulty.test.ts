import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DIFFICULTY,
  deriveDifficulty,
  derivePracticeDifficulty,
} from './difficulty';

describe('deriveDifficulty', () => {
  it('returns default difficulty 3 when proficiencies array is empty', () => {
    expect(deriveDifficulty([])).toBe(DEFAULT_DIFFICULTY);
    expect(deriveDifficulty([])).toBe(3);
  });

  it('returns default difficulty 3 when all concepts are unassessed', () => {
    const proficiencies = [
      { score: 80, assessed: false },
      { score: 20, assessed: false },
    ];
    expect(deriveDifficulty(proficiencies)).toBe(3);
  });

  it('ignores unassessed concepts when computing the mean', () => {
    const proficiencies = [
      { score: 90, assessed: true },
      { score: 10, assessed: false }, // Should be ignored
    ];
    // Mean of assessed is 90 -> difficulty 5
    expect(deriveDifficulty(proficiencies)).toBe(5);
  });

  it('returns default difficulty 3 when score evaluation results in NaN', () => {
    const proficiencies = [{ score: Number.NaN, assessed: true }];
    expect(deriveDifficulty(proficiencies)).toBe(DEFAULT_DIFFICULTY);
    expect(deriveDifficulty(proficiencies)).toBe(3);
  });

  describe('calibrated threshold bands', () => {
    it('maps mean < 30 to difficulty 1', () => {
      expect(deriveDifficulty([{ score: 0, assessed: true }])).toBe(1);
      expect(deriveDifficulty([{ score: 29.9, assessed: true }])).toBe(1);
      expect(
        deriveDifficulty([
          { score: 20, assessed: true },
          { score: 25, assessed: true },
        ]),
      ).toBe(1);
    });

    it('maps 30 <= mean < 50 to difficulty 2', () => {
      expect(deriveDifficulty([{ score: 30, assessed: true }])).toBe(2);
      expect(deriveDifficulty([{ score: 49.9, assessed: true }])).toBe(2);
      expect(
        deriveDifficulty([
          { score: 35, assessed: true },
          { score: 45, assessed: true },
        ]),
      ).toBe(2);
    });

    it('maps 50 <= mean < 70 to difficulty 3', () => {
      expect(deriveDifficulty([{ score: 50, assessed: true }])).toBe(3);
      expect(deriveDifficulty([{ score: 69.9, assessed: true }])).toBe(3);
      expect(
        deriveDifficulty([
          { score: 55, assessed: true },
          { score: 65, assessed: true },
        ]),
      ).toBe(3);
    });

    it('maps 70 <= mean < 85 to difficulty 4', () => {
      expect(deriveDifficulty([{ score: 70, assessed: true }])).toBe(4);
      expect(deriveDifficulty([{ score: 84.9, assessed: true }])).toBe(4);
      expect(
        deriveDifficulty([
          { score: 75, assessed: true },
          { score: 80, assessed: true },
        ]),
      ).toBe(4);
    });

    it('maps mean >= 85 to difficulty 5', () => {
      expect(deriveDifficulty([{ score: 85, assessed: true }])).toBe(5);
      expect(deriveDifficulty([{ score: 100, assessed: true }])).toBe(5);
      expect(
        deriveDifficulty([
          { score: 85, assessed: true },
          { score: 95, assessed: true },
        ]),
      ).toBe(5);
    });
  });
});

describe('derivePracticeDifficulty', () => {
  it('steps down by 1 level for difficulty 5 -> 4', () => {
    expect(derivePracticeDifficulty(5)).toBe(4);
  });

  it('steps down by 1 level for difficulty 4 -> 3', () => {
    expect(derivePracticeDifficulty(4)).toBe(3);
  });

  it('steps down by 1 level for difficulty 3 -> 2', () => {
    expect(derivePracticeDifficulty(3)).toBe(2);
  });

  it('steps down by 1 level for difficulty 2 -> 1', () => {
    expect(derivePracticeDifficulty(2)).toBe(1);
  });

  it('clamps at floor 1 when system difficulty is 1', () => {
    expect(derivePracticeDifficulty(1)).toBe(1);
  });
});
