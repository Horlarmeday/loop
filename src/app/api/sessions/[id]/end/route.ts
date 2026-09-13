import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { endInterviewSession } from '@/lib/interview';
import { SessionConfigError, SessionError } from '@/lib/session';

export const runtime = 'nodejs';

export async function POST(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  try {
    const result = await endInterviewSession({
      sessionId: id,
      userId: user.id,
    });

    // ! The room must not learn the turn cap or probe budget, so the ended
    // ! session reports only that it is over ([[adr-0005]]). completionReason
    // ! stays server-side: naming "we're out of time" reveals the cap.
    return NextResponse.json({
      sessionId: result.session.id,
      status: result.session.status,
      endedAt: result.session.endedAt,
      isCompleted: true,
    });
  } catch (error) {
    if (error instanceof SessionConfigError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 },
      );
    }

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
            { error: 'Session is not active' },
            { status: 409 },
          );
      }
    }

    console.error('Failed to end interview session', error);
    return NextResponse.json(
      { error: 'Failed to end session' },
      { status: 500 },
    );
  }
}
