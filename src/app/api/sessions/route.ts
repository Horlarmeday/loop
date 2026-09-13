import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { createInterviewSession } from '@/lib/interview';
import { ModelResponseError } from '@/lib/model/types';
import { SessionError, sessionConfigInputSchema } from '@/lib/session';

export const runtime = 'nodejs';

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

  const parseResult = sessionConfigInputSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      {
        error: 'Invalid session configuration',
        issues: parseResult.error.issues,
      },
      { status: 400 },
    );
  }

  const user = await getCurrentUser();

  try {
    const result = await createInterviewSession({
      userId: user.id,
      input: parseResult.data,
      signal: request.signal,
    });

    return NextResponse.json(
      {
        sessionId: result.session.id,
        status: result.session.status,
        config: result.session.config,
        tokensIn: result.session.tokensIn,
        tokensOut: result.session.tokensOut,
        costUsd: result.session.costUsd,
        question: {
          id: result.question.id,
          conceptId: result.question.conceptId,
          content: result.message.content,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('Failed to create interview session', error);

    if (error instanceof SessionError && error.code === 'UNKNOWN_TOPIC') {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof ModelResponseError) {
      return NextResponse.json(
        {
          error: error.message,
          provider: error.provider,
          model: error.model,
          finishReason: error.finishReason,
          blockReason: error.blockReason,
        },
        { status: 502 },
      );
    }

    // Mask raw exceptions to avoid leaking internal infrastructure details
    return NextResponse.json(
      { error: 'Failed to create interview session' },
      { status: 500 },
    );
  }
}
