import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { SessionError } from '@/lib/session/errors';
import { endLessonSession, TutorStateError } from '@/lib/tutor';

export const runtime = 'nodejs';

export async function POST(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  try {
    const result = await endLessonSession({
      sessionId: id,
      userId: user.id,
    });

    return NextResponse.json({
      sessionId: result.session.id,
      status: result.session.status,
      endedAt: result.session.endedAt,
      isCompleted: true,
      recap: result.recap,
    });
  } catch (error) {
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
            { error: 'Lesson session is not active' },
            { status: 409 },
          );
      }
    }

    if (error instanceof TutorStateError) {
      return NextResponse.json(
        { error: 'Lesson session state is invalid' },
        { status: 500 },
      );
    }

    console.error('Failed to end lesson session', error);
    return NextResponse.json(
      { error: 'Failed to end lesson session' },
      { status: 500 },
    );
  }
}
