import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { recordTransportLoss } from '@/lib/interview';
import { SessionError } from '@/lib/session';

export const runtime = 'nodejs';

export async function POST(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  try {
    const result = await recordTransportLoss({
      sessionId: id,
      userId: user.id,
    });

    return NextResponse.json({
      sessionId: result.sessionId,
      transportLostAt: result.transportLostAt,
      ok: true,
    });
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
        case 'INVALID_MODE':
          return NextResponse.json(
            { error: 'Session is not a voice session' },
            { status: 400 },
          );
        case 'NOT_ACTIVE':
          return NextResponse.json(
            { error: 'Session is not active' },
            { status: 409 },
          );
      }
    }

    console.error('Failed to record transport loss', error);
    return NextResponse.json(
      { error: 'Failed to record transport loss' },
      { status: 500 },
    );
  }
}
