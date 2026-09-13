import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getSessionWithConfig } from '@/lib/interview';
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

    // ! Serialise deliberately, never the raw row. turnCap, probeBudget,
    // ! turnCount, probesCount, questionIndex and difficulty must not be
    // ! visible OR inferable in the room ([[adr-0005]]); shipping them in JSON
    // ! makes them readable in devtools. The user only gets back what they chose.
    const messages = session.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      createdAt: m.createdAt,
    }));
    const prompt = [...messages].reverse().find((m) => m.role === 'ASSISTANT');

    return NextResponse.json({
      sessionId: session.id,
      status: session.status,
      practice: session.practice,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      config: {
        topic: session.config.topic,
        style: session.config.style,
        length: session.config.length,
        practice: session.config.practice,
      },
      prompt: prompt ? { id: prompt.id, content: prompt.content } : null,
      transcript: messages,
    });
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
