import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getSessionWithConfig, toRoomView } from '@/lib/interview';
import { SessionConfigError, SessionError } from '@/lib/session';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  try {
    const session = await getSessionWithConfig(id, user.id);

    // ! One projection, not two. toRoomView is the single allow-list deciding
    // ! what may reach the browser ([[adr-0005]]); hand-rolling the same strip
    // ! here would be a second place for a counter to creep back in.
    return NextResponse.json(toRoomView(session));
  } catch (error) {
    if (error instanceof SessionConfigError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 },
      );
    }

    if (error instanceof SessionError) {
      if (error.code === 'NOT_FOUND') {
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );
      }
      if (error.code === 'FORBIDDEN') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    console.error('Failed to get session', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
