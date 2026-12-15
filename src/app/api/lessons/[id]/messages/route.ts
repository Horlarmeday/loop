import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import {
  isTimeoutError,
  ModelResponseError,
  ModelUnavailableError,
} from '@/lib/model/types';
import { SessionError } from '@/lib/session/errors';
import {
  advanceLessonSession,
  getLessonSession,
  toLessonTurnView,
  TutorGraderError,
  TutorStateError,
} from '@/lib/tutor';

export const runtime = 'nodejs';
export const maxDuration = 120;

const messageBodySchema = z.object({
  content: z.string().trim().min(1, 'Content is required'),
});

function mapErrorResponse(error: unknown) {
  if (error instanceof SessionError) {
    switch (error.code) {
      case 'NOT_FOUND':
        return NextResponse.json(
          { error: 'Lesson session not found' },
          { status: 404 },
        );
      case 'FORBIDDEN':
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      case 'NOT_ACTIVE':
        return NextResponse.json(
          { error: 'Lesson session is not accepting answers' },
          { status: 409 },
        );
      case 'EMPTY_CONTENT':
        return NextResponse.json(
          { error: 'Answer content cannot be empty' },
          { status: 400 },
        );
    }
  }

  if (error instanceof TutorStateError) {
    return NextResponse.json(
      { error: 'Invalid lesson state transition' },
      { status: 400 },
    );
  }

  if (error instanceof ModelUnavailableError) {
    return NextResponse.json(
      {
        error: error.quotaExhausted
          ? 'Model quota exhausted, retry later'
          : 'Model provider is temporarily unavailable',
        provider: error.provider,
        model: error.model,
        retryAfterSeconds: error.retryAfterSeconds,
      },
      {
        status: error.quotaExhausted ? 429 : 503,
        headers: error.retryAfterSeconds
          ? { 'Retry-After': String(error.retryAfterSeconds) }
          : undefined,
      },
    );
  }

  if (
    error instanceof ModelResponseError ||
    error instanceof TutorGraderError
  ) {
    return NextResponse.json(
      {
        error: 'Tutor model produced an unusable response',
        provider: error.provider,
        model: error.model,
      },
      { status: 502 },
    );
  }

  if (isTimeoutError(error)) {
    return NextResponse.json(
      { error: 'Tutor model timed out, retry when ready' },
      { status: 504 },
    );
  }

  console.error('Failed to advance lesson turn', error);
  return NextResponse.json(
    { error: 'Failed to process lesson turn' },
    { status: 500 },
  );
}

function getSafeStreamErrorPayload(error: unknown): {
  error: string;
  status: number;
} {
  if (error instanceof ModelUnavailableError) {
    return {
      error: error.quotaExhausted
        ? 'Model quota exhausted, retry later'
        : 'Model provider is temporarily unavailable',
      status: error.quotaExhausted ? 429 : 503,
    };
  }
  if (
    error instanceof ModelResponseError ||
    error instanceof TutorGraderError
  ) {
    return {
      error: 'Tutor model produced an unusable response',
      status: 502,
    };
  }
  if (error instanceof TutorStateError) {
    return { error: 'Invalid lesson state transition', status: 400 };
  }
  if (error instanceof SessionError) {
    return { error: error.message, status: 409 };
  }
  if (isTimeoutError(error)) {
    return { error: 'Tutor model timed out, retry when ready', status: 504 };
  }
  return { error: 'Failed to process lesson turn', status: 500 };
}

export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400 },
    );
  }

  const parseResult = messageBodySchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      {
        error: 'Invalid answer payload',
        issues: parseResult.error.issues,
      },
      { status: 400 },
    );
  }

  const user = await getCurrentUser();
  const wantsSse = request.headers.get('accept')?.includes('text/event-stream');

  if (!wantsSse) {
    try {
      const result = await advanceLessonSession({
        sessionId: id,
        userId: user.id,
        content: parseResult.data.content,
        signal: request.signal,
      });

      return NextResponse.json(toLessonTurnView(result), { status: 201 });
    } catch (error) {
      return mapErrorResponse(error);
    }
  }

  // Pre-validate session access and active status before opening the SSE stream
  try {
    const { session, state } = await getLessonSession({
      sessionId: id,
      userId: user.id,
    });
    if (
      session.status !== 'ACTIVE' ||
      state.isCompleted ||
      state.phase === 'RECAP'
    ) {
      return NextResponse.json(
        { error: 'Lesson session is not accepting answers' },
        { status: 409 },
      );
    }
  } catch (error) {
    return mapErrorResponse(error);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(
              `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
            ),
          );
        } catch {
          closed = true;
        }
      };

      try {
        const result = await advanceLessonSession({
          sessionId: id,
          userId: user.id,
          content: parseResult.data.content,
          signal: request.signal,
          onGrade: (grade) => {
            sendEvent('grade', grade);
          },
          onDelta: (text) => {
            sendEvent('delta', { text });
          },
        });

        sendEvent('done', toLessonTurnView(result));
      } catch (error) {
        console.error('Failed to stream lesson turn', error);
        sendEvent('error', getSafeStreamErrorPayload(error));
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
