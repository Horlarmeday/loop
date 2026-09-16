import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { resumeInterviewSession } from '@/lib/interview';
import { SessionError } from '@/lib/session';

export const runtime = 'nodejs';

export async function POST(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  try {
    const result = await resumeInterviewSession({
      sessionId: id,
      userId: user.id,
    });

    return NextResponse.json({
      sessionId: result.session.id,
      status: result.session.status,
      mode: result.session.mode,
      resumable: result.session.resumable,
      isResumed: true,
      context: {
        topic: result.session.config.topic,
        style: result.session.config.style,
        length: result.session.config.length,
      },
      currentQuestion: result.session.state.currentQuestion
        ? {
            id: result.session.state.currentQuestion.id,
            conceptId: result.session.state.currentQuestion.conceptId,
            prompt: result.session.state.currentQuestion.prompt,
          }
        : null,
      messages: result.messages.map((m) => ({
        id: m.id,
        role: m.role === 'ASSISTANT' ? 'INTERVIEWER' : 'YOU',
        content: m.content,
        createdAt: m.createdAt,
      })),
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
        case 'NOT_RESUMABLE':
          return NextResponse.json(
            { error: 'Session cannot be resumed' },
            { status: 409 },
          );
      }
    }

    console.error('Failed to resume interview session', error);
    return NextResponse.json(
      { error: 'Failed to resume session' },
      { status: 500 },
    );
  }
}
