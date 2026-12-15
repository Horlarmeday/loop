import { describe, expect, it } from 'vitest';
import { initLessonState } from './machine';
import {
  assembleTutorPrompt,
  buildTutorSystemPrompt,
  formatTutorDirective,
} from './prompt';
import type { LessonConfig, LessonPathItem, LessonQuestion } from './types';

describe('Tutor prompt assembly (Tier-1)', () => {
  const c1: LessonPathItem = {
    conceptId: 'cache-invalidation',
    title: 'Cache Invalidation',
    summary: 'Consistency between cache and durable storage.',
    startingMode: 'ARTICULATE',
    initialAssessed: true,
    initialScore: 68,
  };
  const c2: LessonPathItem = {
    conceptId: 'cache-stampede',
    title: 'Cache Stampede',
    summary: 'Mitigating synchronized misses on hot keys.',
    startingMode: 'EXPLAIN',
    initialAssessed: true,
    initialScore: 35,
  };
  const q1: LessonQuestion = {
    id: 'q1',
    conceptId: 'cache-invalidation',
    prompt: 'What happens if cache delete runs before DB commit?',
    modelAnswer: 'Stale read repopulates the cache.',
    approved: true,
  };
  const config: LessonConfig = {
    topicId: 'system-design',
    maxConcepts: 2,
    turnCap: 12,
  };

  it('keeps the system prompt prefix byte-identical across turns (ADR-0007 prompt caching)', () => {
    const { state, directive } = initLessonState({
      config,
      path: [c1, c2],
      currentQuestion: q1,
    });

    const turn1 = assembleTutorPrompt({
      state,
      transcript: [],
      directive,
    });

    const turn2 = assembleTutorPrompt({
      state: { ...state, turnCount: 3, phase: 'REFINING' },
      transcript: [
        { role: 'assistant', content: 'Walk me through cache invalidation.' },
        { role: 'user', content: 'Cache-aside deletes keys.' },
      ],
      directive: {
        kind: 'CRITIQUE_AND_REFINE',
        concept: c1,
        critique: {
          verdict: 'SHAKY',
          missed: ['Dual-write race'],
          seniorWouldName: ['Write-through vs cache-aside latency'],
          whatToCut: [],
          gapReason: null,
          summary: 'Missed tradeoff.',
        },
      },
    });

    expect(turn1.system).toBe(turn2.system);
    expect(turn1.system).toBe(
      buildTutorSystemPrompt({ topicId: 'system-design', path: [c1, c2] }),
    );
    // Earlier assistant message in turn2 stays unmodified for prefix cache hit
    expect(turn2.messages[0]).toEqual({
      role: 'assistant',
      content: 'Walk me through cache invalidation.',
    });
    expect(turn2.messages[1].content).toContain(
      '[Tutor Directive: CRITIQUE_AND_REFINE]',
    );
  });

  it('encodes warm non-celebratory persona rules and audio-friendly limits', () => {
    const system = buildTutorSystemPrompt({
      topicId: 'system-design',
      path: [c1],
    });

    expect(system).toContain('warm');
    expect(system).toContain('never celebratory');
    expect(system).toContain('ONE concept at a time');
    expect(system).toContain('EXACTLY ONE check-in question');
    expect(system).toContain('never lecture');
  });

  it('formats all directive kinds cleanly including RECAP knownWell/toReview', () => {
    const openExplain = formatTutorDirective({
      kind: 'OPEN_EXPLAIN',
      concept: c2,
      question: q1,
    });
    expect(openExplain).toContain('OPEN_EXPLAIN');
    expect(openExplain).toContain(q1.prompt);

    const fallback = formatTutorDirective({
      kind: 'FALLBACK_TO_EXPLAIN',
      concept: c1,
      question: q1,
      critique: {
        verdict: 'GAP',
        missed: ['Invalidation timing'],
        seniorWouldName: ['Cache-aside'],
        whatToCut: [],
        gapReason: 'Confused write-behind with cache-aside.',
        summary: 'Real gap.',
      },
    });
    expect(fallback).toContain('FALLBACK_TO_EXPLAIN');
    expect(fallback).toContain('Confused write-behind with cache-aside.');

    const recap = formatTutorDirective({
      kind: 'RECAP',
      reason: 'TURN_CAP_REACHED',
      recap: {
        knownWell: [{ conceptId: 'c1', conceptTitle: 'Cache Invalidation' }],
        toReview: [{ conceptId: 'c2', conceptTitle: 'Cache Stampede' }],
      },
    });
    expect(recap).toContain('Known well: Cache Invalidation');
    expect(recap).toContain('To review next: Cache Stampede');
  });
});
