import { describe, expect, it } from 'vitest';
import { parseTopicVerdictsSnapshot, recordOutcomeInputSchema } from './schema';

describe('recordOutcomeInputSchema', () => {
  it('accepts valid multi-topic outcome input and deduplicates topicIds', () => {
    const result = recordOutcomeInputSchema.safeParse({
      topicIds: ['system-design', 'postgres', 'system-design'],
      date: '2026-09-20',
      passed: false,
      notes: '  Missed partitioning tradeoffs under load.  ',
    });

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.topicIds).toEqual(['system-design', 'postgres']);
    expect(result.data.date.toISOString()).toBe('2026-09-20T00:00:00.000Z');
    expect(result.data.passed).toBe(false);
    expect(result.data.notes).toBe('Missed partitioning tradeoffs under load.');
  });

  it('normalizes blank notes to null and strips client-supplied verdict fields', () => {
    const result = recordOutcomeInputSchema.safeParse({
      topicIds: ['nodejs'],
      date: '2026-09-15T14:30:00.000Z',
      passed: true,
      notes: '   ',
      standingVerdict: 'PASS',
      topicVerdicts: { nodejs: { status: 'PASS' } },
    });

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.notes).toBeNull();
    expect(result.data.date.toISOString()).toBe('2026-09-15T00:00:00.000Z');
    expect('standingVerdict' in result.data).toBe(false);
    expect('topicVerdicts' in result.data).toBe(false);
  });

  it('rejects empty topicIds and unknown topic ids', () => {
    const empty = recordOutcomeInputSchema.safeParse({
      topicIds: [],
      date: '2026-09-20',
      passed: true,
    });
    expect(empty.success).toBe(false);

    const unknown = recordOutcomeInputSchema.safeParse({
      topicIds: ['rust-internals'],
      date: '2026-09-20',
      passed: true,
    });
    expect(unknown.success).toBe(false);
  });

  it('rejects invalid calendar dates like 2026-02-31 and future dates > 24h ahead', () => {
    const invalidCalendar = recordOutcomeInputSchema.safeParse({
      topicIds: ['postgres'],
      date: '2026-02-31',
      passed: true,
    });
    expect(invalidCalendar.success).toBe(false);

    const futureDate = new Date(Date.now() + 3 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const future = recordOutcomeInputSchema.safeParse({
      topicIds: ['postgres'],
      date: futureDate,
      passed: false,
    });
    expect(future.success).toBe(false);
  });
});

describe('parseTopicVerdictsSnapshot', () => {
  it('parses valid topic verdict snapshots and ignores malformed entries', () => {
    const parsed = parseTopicVerdictsSnapshot({
      'system-design': {
        status: 'NOT_READY',
        blockingReason: 'Coverage low',
        namedBarTitle: 'Senior system design loop',
        evaluatedAt: '2026-09-20T00:00:00.000Z',
      },
      invalid: { status: 'MAYBE' },
      nullEntry: null,
    });

    expect(Object.keys(parsed)).toEqual(['system-design']);
    expect(parsed['system-design']).toEqual({
      status: 'NOT_READY',
      blockingReason: 'Coverage low',
      namedBarTitle: 'Senior system design loop',
      evaluatedAt: '2026-09-20T00:00:00.000Z',
    });
  });

  it('returns empty object for non-object JSON values', () => {
    expect(parseTopicVerdictsSnapshot(null)).toEqual({});
    expect(parseTopicVerdictsSnapshot(['bad'])).toEqual({});
  });
});
