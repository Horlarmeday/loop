import { describe, expect, it } from 'vitest';
import {
  MAX_FEEDBACK_NOTE_LENGTH,
  parseFeedbackSearchParams,
  reportFeedbackInputSchema,
} from './feedback-schema';

describe('reportFeedbackInputSchema', () => {
  it('accepts thumbs up (true) and trims optional note', () => {
    const parsed = reportFeedbackInputSchema.safeParse({
      verdict: true,
      note: '  Accurate gap mapping on replication.  ',
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        verdict: true,
        note: 'Accurate gap mapping on replication.',
      });
    }
  });

  it('accepts thumbs down (false) with omitted note as undefined', () => {
    const parsed = reportFeedbackInputSchema.safeParse({
      verdict: false,
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.verdict).toBe(false);
      expect(parsed.data.note).toBeUndefined();
    }
  });

  it('transforms empty or whitespace-only note to null', () => {
    const parsed = reportFeedbackInputSchema.safeParse({
      verdict: false,
      note: '    ',
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({ verdict: false, note: null });
    }
  });

  it('accepts null verdict to clear feedback when note is null or omitted', () => {
    expect(reportFeedbackInputSchema.safeParse({ verdict: null }).success).toBe(
      true,
    );
    expect(
      reportFeedbackInputSchema.safeParse({ verdict: null, note: null })
        .success,
    ).toBe(true);
    expect(
      reportFeedbackInputSchema.safeParse({ verdict: null, note: '   ' })
        .success,
    ).toBe(true);
  });

  it('rejects non-empty note when verdict is null', () => {
    const parsed = reportFeedbackInputSchema.safeParse({
      verdict: null,
      note: 'I explained caching well',
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toContain(
        'Cannot save a feedback note without a verdict',
      );
    }
  });

  it('rejects notes longer than MAX_FEEDBACK_NOTE_LENGTH', () => {
    const parsed = reportFeedbackInputSchema.safeParse({
      verdict: false,
      note: 'x'.repeat(MAX_FEEDBACK_NOTE_LENGTH + 1),
    });

    expect(parsed.success).toBe(false);
  });

  it('rejects invalid verdict types', () => {
    expect(
      reportFeedbackInputSchema.safeParse({ verdict: 'agree' }).success,
    ).toBe(false);
    expect(reportFeedbackInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('parseFeedbackSearchParams', () => {
  it('applies sensible defaults for empty search params', () => {
    const parsed = parseFeedbackSearchParams(new URLSearchParams());

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        verdict: 'rated',
        topic: undefined,
        hasNote: false,
        includeTranscript: false,
        limit: 50,
      });
    }
  });

  it('parses full query parameters including topic, hasNote, includeTranscript, and limit', () => {
    const parsed = parseFeedbackSearchParams(
      new URLSearchParams(
        'verdict=disagree&topic=system-design&hasNote=true&includeTranscript=true&limit=25',
      ),
    );

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        verdict: 'disagree',
        topic: 'system-design',
        hasNote: true,
        includeTranscript: true,
        limit: 25,
      });
    }
  });

  it('accepts baseline topic filter', () => {
    const parsed = parseFeedbackSearchParams(
      new URLSearchParams('verdict=all&topic=baseline'),
    );

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.topic).toBe('baseline');
      expect(parsed.data.verdict).toBe('all');
    }
  });

  it('rejects invalid verdict, topic, or out-of-range limit', () => {
    expect(
      parseFeedbackSearchParams(new URLSearchParams('verdict=unknown')).success,
    ).toBe(false);
    expect(
      parseFeedbackSearchParams(new URLSearchParams('topic=nonexistent'))
        .success,
    ).toBe(false);
    expect(
      parseFeedbackSearchParams(new URLSearchParams('limit=0')).success,
    ).toBe(false);
    expect(
      parseFeedbackSearchParams(new URLSearchParams('limit=201')).success,
    ).toBe(false);
    expect(
      parseFeedbackSearchParams(new URLSearchParams('limit=abc')).success,
    ).toBe(false);
  });
});
