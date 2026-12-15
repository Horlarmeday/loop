import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { SessionError } from '@/lib/session/errors';
import { getLessonSession, toLessonView, TutorStateError } from '@/lib/tutor';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  try {
    const { session, state } = await getLessonSession({
      sessionId: id,
      userId: user.id,
    });

    return NextResponse.json(
      toLessonView({
        session,
        state,
        messages: session.messages,
      }),
    );
  } catch (error) {
    if (error instanceof SessionError) {
      if (error.code === 'NOT_FOUND') {
        return NextResponse.json(
          { error: 'Lesson session not found' },
          { status: 404 },
        );
      }
      if (error.code === 'FORBIDDEN') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    if (error instanceof TutorStateError) {
      return NextResponse.json(
        { error: 'Lesson session state is invalid' },
        { status: 500 },
      );
    }

    console.error('Failed to get lesson session', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
