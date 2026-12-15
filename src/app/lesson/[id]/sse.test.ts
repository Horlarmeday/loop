import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GradedTurnPayload, LessonTurnView } from '@/lib/tutor';
import {
  LessonSessionOver,
  LessonTurnFailed,
  consumeLessonSseStream,
  submitLessonTurnStream,
  toLessonFailure,
} from './sse';

function makeStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

const sampleGrade: GradedTurnPayload = {
  kind: 'articulation',
  result: {
    verdict: 'SHAKY',
    missed: ['Write-through latency impact'],
    seniorWouldName: ['Thundering herd mitigation'],
    whatToCut: [],
    gapReason: null,
    summary: 'Missing stampede handling.',
  },
};

const sampleTurn: LessonTurnView = {
  sessionId: 'lesson-1',
  status: 'ACTIVE',
  phase: 'REFINING',
  mode: 'ARTICULATE',
  currentConcept: {
    conceptId: 'cache-invalidation',
    title: 'Cache invalidation',
  },
  path: [
    {
      conceptId: 'cache-invalidation',
      title: 'Cache invalidation',
      startingMode: 'ARTICULATE',
    },
  ],
  conceptIndex: 0,
  currentPrompt: {
    kind: 'articulation',
    phase: 'REFINING',
    text: 'Take one tighter pass.',
  },
  completionReason: null,
  fellBackToExplain: false,
  isCompleted: false,
  recap: null,
  grade: sampleGrade,
  tutorMessage: {
    id: 'msg-2',
    role: 'TUTOR',
    content: 'Good start — tighten the thundering herd tradeoff.',
    conceptId: 'cache-invalidation',
    createdAt: '2026-12-15T09:00:00Z',
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('lesson SSE stream consumer', () => {
  it('reconstructs grade, delta, and done events across arbitrary chunk boundaries', async () => {
    const fullPayload = [
      ': keepalive\n\n',
      `event: grade\ndata: ${JSON.stringify(sampleGrade)}\n\n`,
      'event: delta\ndata: {"text":"Good start — "}\n\n',
      'event: delta\ndata: {"text":"tighten the thundering herd tradeoff."}\n\n',
      `event: done\ndata: ${JSON.stringify(sampleTurn)}\n\n`,
    ].join('');

    // Split across irregular UTF-8 / frame boundaries
    const chunks = [
      fullPayload.slice(0, 17),
      fullPayload.slice(17, 65),
      fullPayload.slice(65, 190),
      fullPayload.slice(190, 250),
      fullPayload.slice(250),
    ];

    const grades: GradedTurnPayload[] = [];
    const deltas: string[] = [];

    const result = await consumeLessonSseStream(makeStream(chunks), {
      onGrade: (g) => grades.push(g),
      onDelta: (t) => deltas.push(t),
    });

    expect(grades).toEqual([sampleGrade]);
    expect(deltas).toEqual([
      'Good start — ',
      'tighten the thundering herd tradeoff.',
    ]);
    expect(result).toEqual(sampleTurn);
  });

  it('handles trailing done frame without trailing double newline', async () => {
    const stream = makeStream([
      `event: done\ndata: ${JSON.stringify(sampleTurn)}`,
    ]);

    const result = await consumeLessonSseStream(stream);
    expect(result).toEqual(sampleTurn);
  });

  it('maps SSE error frames to LessonTurnFailed and LessonSessionOver', async () => {
    await expect(
      consumeLessonSseStream(
        makeStream(['event: error\ndata: {"error":"Quota","status":429}\n\n']),
      ),
    ).rejects.toMatchObject({
      name: 'LessonTurnFailed',
      failure: { kind: 'quota-exhausted', retryable: false },
    });

    await expect(
      consumeLessonSseStream(
        makeStream([
          'event: error\ndata: {"error":"Bad output","status":502}\n\n',
        ]),
      ),
    ).rejects.toMatchObject({
      name: 'LessonTurnFailed',
      failure: { kind: 'unusable-response', retryable: true },
    });

    await expect(
      consumeLessonSseStream(
        makeStream([
          'event: error\ndata: {"error":"Completed","status":409}\n\n',
        ]),
      ),
    ).rejects.toBeInstanceOf(LessonSessionOver);
  });

  it('throws retryable LessonTurnFailed when stream ends without done', async () => {
    await expect(
      consumeLessonSseStream(
        makeStream(['event: delta\ndata: {"text":"partial"}\n\n']),
      ),
    ).rejects.toMatchObject({
      name: 'LessonTurnFailed',
      failure: { kind: 'provider-unavailable', retryable: true },
    });
  });

  it('handles pre-stream HTTP errors and JSON fallback in submitLessonTurnStream', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: 'Done' }), { status: 409 }),
        ),
    );
    await expect(
      submitLessonTurnStream({ sessionId: 'lesson-1', content: 'Answer' }),
    ).rejects.toBeInstanceOf(LessonSessionOver);

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: 'Quota' }), { status: 429 }),
        ),
    );
    await expect(
      submitLessonTurnStream({ sessionId: 'lesson-1', content: 'Answer' }),
    ).rejects.toMatchObject({
      failure: toLessonFailure(429),
    });

    const onGrade = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify(sampleTurn), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const jsonResult = await submitLessonTurnStream({
      sessionId: 'lesson-1',
      content: 'Answer',
      onGrade,
    });
    expect(jsonResult).toEqual(sampleTurn);
    expect(onGrade).toHaveBeenCalledWith(sampleGrade);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValueOnce(new Error('Network down')),
    );
    await expect(
      submitLessonTurnStream({ sessionId: 'lesson-1', content: 'Answer' }),
    ).rejects.toBeInstanceOf(LessonTurnFailed);
  });
});
