import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { recordCandidateAnswer } from '@/lib/interview';
import { SessionError } from '@/lib/session';

export const runtime = 'nodejs';

const answerBodySchema = z.object({
  content: z.string().trim().min(1, 'Content is required'),
});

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

  const parseResult = answerBodySchema.safeParse(body);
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

  try {
    const result = await recordCandidateAnswer({
      sessionId: id,
      userId: user.id,
      content: parseResult.data.content,
    });

    return NextResponse.json(
      {
        messageId: result.message.id,
        sessionId: result.message.sessionId,
        role: result.message.role,
        content: result.message.content,
        createdAt: result.message.createdAt,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof SessionError) {
      switch (error.code) {
        case 'NOT_FOUND':
          return NextResponse.json(
            { error: 'Session not found' },
            { status: 404 },
          );
        case 'FORBIDDEN':
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        case 'NOT_ACTIVE':
          return NextResponse.json(
            { error: 'Session is not accepting answers' },
            { status: 409 },
          );
        case 'EMPTY_CONTENT':
          return NextResponse.json(
            { error: 'Answer content cannot be empty' },
            { status: 400 },
          );
      }
    }

    console.error('Failed to record candidate answer', error);
    return NextResponse.json(
      { error: 'Failed to record answer' },
      { status: 500 },
    );
  }
}
