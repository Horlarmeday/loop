import { describe, expect, it } from 'vitest';
import type { LessonState } from './types';
import { deriveCurrentPrompt, toLessonTurnView, toLessonView } from './view';

function makeState(overrides: Partial<LessonState> = {}): LessonState {
  return {
    phase: 'ARTICULATING',
    mode: 'ARTICULATE',
    config: { topicId: 'system-design', maxConcepts: 2, turnCap: 12 },
    path: [
      {
        conceptId: 'cache-invalidation',
        title: 'Cache invalidation',
        summary: 'Write-through, write-aside, TTL strategies.',
        startingMode: 'ARTICULATE',
        initialAssessed: true,
        initialScore: 62,
      },
      {
        conceptId: 'rate-limiting',
        title: 'Rate limiting',
        summary: 'Token bucket and leaky bucket tradeoffs.',
        startingMode: 'EXPLAIN',
        initialAssessed: false,
        initialScore: null,
      },
    ],
    conceptIndex: 0,
    currentQuestion: {
      id: 'q-1',
      conceptId: 'cache-invalidation',
      prompt: 'When does write-through outperform cache-aside?',
      modelAnswer: 'SECRET_MODEL_ANSWER_DO_NOT_LEAK',
      approved: true,
    },
    attemptsOnConcept: 0,
    fellBackToExplain: false,
    turnCount: 1,
    askedQuestionIds: ['q-1'],
    results: [],
    isCompleted: false,
    ...overrides,
  };
}

describe('tutor view projections', () => {
  it('derives prompts cleanly across all active phases and returns null in RECAP', () => {
    expect(deriveCurrentPrompt(makeState({ phase: 'ARTICULATING' }))).toEqual({
      kind: 'articulation',
      phase: 'ARTICULATING',
      text: 'Explain Cache invalidation as you would to a senior interviewer in ~90 seconds, naming tradeoffs unprompted.',
    });

    expect(deriveCurrentPrompt(makeState({ phase: 'REFINING' }))).toEqual({
      kind: 'articulation',
      phase: 'REFINING',
      text: 'Take one tighter pass on Cache invalidation (~60–90 seconds) incorporating the feedback above.',
    });

    expect(
      deriveCurrentPrompt(makeState({ phase: 'EXPLAINING', mode: 'EXPLAIN' })),
    ).toEqual({
      kind: 'quiz',
      phase: 'EXPLAINING',
      text: 'When does write-through outperform cache-aside?',
    });

    expect(
      deriveCurrentPrompt(
        makeState({ phase: 'RE_EXPLAINING', mode: 'EXPLAIN' }),
      ),
    ).toEqual({
      kind: 'quiz',
      phase: 'RE_EXPLAINING',
      text: 'When does write-through outperform cache-aside?',
    });

    expect(
      deriveCurrentPrompt(
        makeState({
          phase: 'RECAP',
          isCompleted: true,
          completionReason: 'CONCEPTS_COMPLETED',
        }),
      ),
    ).toBeNull();
  });

  it('projects LessonView without leaking modelAnswer or concept summaries', () => {
    const state = makeState({
      phase: 'REFINING',
      fellBackToExplain: false,
    });
    const view = toLessonView({
      session: { id: 'lesson-1', status: 'ACTIVE' },
      state,
      messages: [
        {
          id: 'm1',
          role: 'ASSISTANT',
          content: 'Walk me through cache invalidation.',
          conceptId: 'cache-invalidation',
          createdAt: new Date('2026-12-15T08:00:00Z'),
        },
        {
          id: 'm2',
          role: 'SYSTEM',
          content: 'Internal system note',
          conceptId: null,
          createdAt: new Date('2026-12-15T08:00:01Z'),
        },
        {
          id: 'm3',
          role: 'USER',
          content: 'We invalidate on writes.',
          conceptId: 'cache-invalidation',
          createdAt: new Date('2026-12-15T08:01:00Z'),
        },
      ],
    });

    expect(view.path).toEqual([
      {
        conceptId: 'cache-invalidation',
        title: 'Cache invalidation',
        startingMode: 'ARTICULATE',
      },
      {
        conceptId: 'rate-limiting',
        title: 'Rate limiting',
        startingMode: 'EXPLAIN',
      },
    ]);
    expect(view.conceptIndex).toBe(0);
    expect(view.currentPrompt?.phase).toBe('REFINING');
    expect(view.completionReason).toBeNull();
    expect(view.fellBackToExplain).toBe(false);
    expect(view.messages).toHaveLength(2);
    expect(view.messages.map((m) => m.role)).toEqual(['TUTOR', 'YOU']);

    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain('SECRET_MODEL_ANSWER_DO_NOT_LEAK');
    expect(serialized).not.toContain('Internal system note');
    expect(serialized).not.toContain('initialScore');
  });

  it('projects LessonTurnView with completionReason and without leaking modelAnswer', () => {
    const state = makeState({
      phase: 'RECAP',
      isCompleted: true,
      completionReason: 'CONCEPTS_COMPLETED',
      fellBackToExplain: true,
      recap: {
        knownWell: [
          {
            conceptId: 'cache-invalidation',
            conceptTitle: 'Cache invalidation',
          },
        ],
        toReview: [],
      },
    });

    const turnView = toLessonTurnView({
      session: { id: 'lesson-1', status: 'COMPLETED' },
      state,
      isCompleted: true,
      grade: {
        kind: 'quiz',
        result: {
          verdict: 'CORRECT',
          missingOrWrong: null,
          deeperNuance: 'Stampede protection via singleflight.',
          summary: 'Solid explanation.',
        },
      },
      tutorMessage: {
        id: 'm4',
        content: 'That covers the core tradeoff.',
        conceptId: 'cache-invalidation',
        createdAt: '2026-12-15T08:02:00Z',
      },
    });

    expect(turnView.completionReason).toBe('CONCEPTS_COMPLETED');
    expect(turnView.fellBackToExplain).toBe(true);
    expect(turnView.currentPrompt).toBeNull();
    expect(turnView.path).toHaveLength(2);
    expect(JSON.stringify(turnView)).not.toContain(
      'SECRET_MODEL_ANSWER_DO_NOT_LEAK',
    );
  });
});
