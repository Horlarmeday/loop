import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import {
  isTimeoutError,
  ModelResponseError,
  ModelUnavailableError,
} from '@/lib/model/types';
import { SessionError } from '@/lib/session/errors';
import {
  createLessonSession,
  lessonConfigInputSchema,
  toLessonView,
} from '@/lib/tutor';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400 },
    );
  }

  const parseResult = lessonConfigInputSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      {
        error: 'Invalid lesson configuration',
        issues: parseResult.error.issues,
      },
      { status: 400 },
    );
  }

  const user = await getCurrentUser();

  try {
    const result = await createLessonSession({
      userId: user.id,
      input: parseResult.data,
      signal: request.signal,
    });

    const view = toLessonView({
      session: result.session,
      state: result.session.state,
      messages: [result.tutorMessage],
    });

    return NextResponse.json(
      {
        ...view,
        config: result.session.config,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('Failed to create lesson session', error);

    if (
      error instanceof SessionError &&
      (error.code === 'UNKNOWN_TOPIC' || error.code === 'UNKNOWN_CONCEPT')
    ) {
      return NextResponse.json({ error: error.message }, { status: 400 });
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

    if (error instanceof ModelResponseError) {
      return NextResponse.json(
        {
          error: 'Tutor model produced an unusable response',
          provider: error.provider,
          model: error.model,
          finishReason: error.finishReason,
          blockReason: error.blockReason,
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

    return NextResponse.json(
      { error: 'Failed to create lesson session' },
      { status: 500 },
    );
  }
}
