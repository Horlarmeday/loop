import { describe, it, expect } from 'vitest';
import {
  isSubstantiveAnswer,
  countSubstantiveAnswers,
  isSessionAbandoned,
  VOICE_ABANDONMENT_WINDOW_MS,
  TEXT_ABANDONMENT_WINDOW_MS,
  MIN_SUBSTANTIVE_ANSWERS,
  MIN_SUBSTANTIVE_LENGTH,
} from './abandonment';

describe('abandonment constants', () => {
  it('should have correct timeout and threshold values', () => {
    expect(VOICE_ABANDONMENT_WINDOW_MS).toBe(3 * 60 * 1000);
    expect(TEXT_ABANDONMENT_WINDOW_MS).toBe(30 * 60 * 1000);
    expect(MIN_SUBSTANTIVE_ANSWERS).toBe(3);
    expect(MIN_SUBSTANTIVE_LENGTH).toBe(50);
  });
});

describe('isSubstantiveAnswer', () => {
  const longContent = 'A'.repeat(50);
  const shortContent = 'A'.repeat(49);

  it('returns true for content >= 50 chars with validTransition=true', () => {
    expect(isSubstantiveAnswer(longContent, true)).toBe(true);
  });

  it('returns false for content < 50 chars with validTransition=true', () => {
    expect(isSubstantiveAnswer(shortContent, true)).toBe(false);
  });

  it('returns false for content >= 50 chars with validTransition=false', () => {
    expect(isSubstantiveAnswer(longContent, false)).toBe(false);
  });

  it('returns true for content >= 50 chars with default validTransition', () => {
    expect(isSubstantiveAnswer(longContent)).toBe(true);
  });

  it('handles whitespace-padded content correctly (trims before checking)', () => {
    const padded = '   ' + shortContent + '   ';
    // length is 55 but trimmed is 49
    expect(isSubstantiveAnswer(padded)).toBe(false);
  });

  it('returns false for empty string', () => {
    expect(isSubstantiveAnswer('')).toBe(false);
  });
});

describe('countSubstantiveAnswers', () => {
  const shortMsg = { role: 'USER', content: 'hello' };
  const longMsg = { role: 'USER', content: 'A'.repeat(50) };
  const systemMsg = { role: 'SYSTEM', content: 'A'.repeat(50) };

  it('uses min(stateAnswerCount, lengthQualified) when stateAnswerCount is provided', () => {
    // 3 long replies with stateAnswerCount=5 -> count = 3
    expect(
      countSubstantiveAnswers({
        stateAnswerCount: 5,
        messages: [longMsg, longMsg, longMsg],
      })
    ).toBe(3);

    // stateAnswerCount=2 with 5 long replies -> count = 2
    expect(
      countSubstantiveAnswers({
        stateAnswerCount: 2,
        messages: [longMsg, longMsg, longMsg, longMsg, longMsg],
      })
    ).toBe(2);
  });

  it('falls back to lengthQualified when stateAnswerCount is null/undefined', () => {
    expect(
      countSubstantiveAnswers({
        stateAnswerCount: null,
        messages: [longMsg, longMsg],
      })
    ).toBe(2);

    expect(
      countSubstantiveAnswers({
        messages: [longMsg],
      })
    ).toBe(1);
  });

  it('correctly filters only USER role messages', () => {
    expect(
      countSubstantiveAnswers({
        messages: [longMsg, systemMsg],
      })
    ).toBe(1);
  });

  it('3 one-word replies (< 50 chars each) -> count = 0', () => {
    expect(
      countSubstantiveAnswers({
        messages: [shortMsg, shortMsg, shortMsg],
      })
    ).toBe(0);
  });
});

describe('isSessionAbandoned', () => {
  const now = new Date('2024-01-01T12:00:00Z');
  
  it('returns not abandoned for non-ACTIVE session', () => {
    const result = isSessionAbandoned({
      status: 'COMPLETED',
      mode: 'VOICE',
      transportLostAt: new Date(now.getTime() - 1000000),
      lastMessageAt: null,
    }, now);
    expect(result).toEqual({ abandoned: false, resumable: false });
  });

  it('returns not abandoned for voice session with no transportLostAt', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'VOICE',
      transportLostAt: null,
      lastMessageAt: null,
    }, now);
    expect(result).toEqual({ abandoned: false, resumable: false });
  });

  it('returns abandoned, resumable=true for voice session with transportLostAt > 3 min ago', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'VOICE',
      transportLostAt: new Date(now.getTime() - (VOICE_ABANDONMENT_WINDOW_MS + 1000)),
      lastMessageAt: null,
    }, now);
    expect(result).toEqual({ abandoned: true, resumable: true });
  });

  it('returns not abandoned for voice session with transportLostAt < 3 min ago', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'VOICE',
      transportLostAt: new Date(now.getTime() - (VOICE_ABANDONMENT_WINDOW_MS - 1000)),
      lastMessageAt: null,
    }, now);
    expect(result).toEqual({ abandoned: false, resumable: false });
  });

  it('returns abandoned, resumable=true for voice session with transportLostAt exactly at 3 min', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'VOICE',
      transportLostAt: new Date(now.getTime() - VOICE_ABANDONMENT_WINDOW_MS),
      lastMessageAt: null,
    }, now);
    expect(result).toEqual({ abandoned: true, resumable: true });
  });

  it('returns abandoned, resumable=false for text session with lastMessageAt > 30 min ago', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'TEXT',
      transportLostAt: null,
      lastMessageAt: new Date(now.getTime() - (TEXT_ABANDONMENT_WINDOW_MS + 1000)),
    }, now);
    expect(result).toEqual({ abandoned: true, resumable: false });
  });

  it('returns not abandoned for text session with lastMessageAt < 30 min ago', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'TEXT',
      transportLostAt: null,
      lastMessageAt: new Date(now.getTime() - (TEXT_ABANDONMENT_WINDOW_MS - 1000)),
    }, now);
    expect(result).toEqual({ abandoned: false, resumable: false });
  });

  it('returns not abandoned for text session with no lastMessageAt and no startedAt/updatedAt', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'TEXT',
      transportLostAt: null,
      lastMessageAt: null,
    }, now);
    expect(result).toEqual({ abandoned: false, resumable: false });
  });

  it('abandons 0-message text session if startedAt > 30 min ago', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'TEXT',
      transportLostAt: null,
      lastMessageAt: null,
      startedAt: new Date(now.getTime() - (TEXT_ABANDONMENT_WINDOW_MS + 1000)),
    }, now);
    expect(result).toEqual({ abandoned: true, resumable: false });
  });

  it('abandons ungraceful voice session with null transportLostAt if startedAt > 30 min ago', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'VOICE',
      transportLostAt: null,
      lastMessageAt: null,
      startedAt: new Date(now.getTime() - (TEXT_ABANDONMENT_WINDOW_MS + 1000)),
    }, now);
    expect(result).toEqual({ abandoned: true, resumable: true });
  });

  it('text sessions are never resumable', () => {
    const result = isSessionAbandoned({
      status: 'ACTIVE',
      mode: 'TEXT',
      transportLostAt: null,
      lastMessageAt: new Date(now.getTime() - TEXT_ABANDONMENT_WINDOW_MS),
    }, now);
    expect(result.resumable).toBe(false);
  });
});
