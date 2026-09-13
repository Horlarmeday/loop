import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { enqueueReportJob } from '@/lib/evaluator';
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

    // ! Enqueue only — no eager processReportJob. The turn route fires one
    // ! because the user is already waiting on a model call behind
    // ! maxDuration = 300; ending is a single UPDATE, and running an evaluator
    // ! pass inside it would trade a snappy end for a request that can hang for
    // ! minutes. The ADR-0008 cron sweeps PENDING rows within five minutes.
    //
    // ! Never allowed to fail the end. The session is already COMPLETED by the
    // ! time endInterviewSession returns, so letting this reach the catch below
    // ! would answer a successful end with a 500 — and the room reads that as
    // ! "could not be ended, it is still running", which is false and cannot be
    // ! retried: the next attempt 409s on a session that is no longer ACTIVE.
    // ! A missing job row is recoverable by the sweep; a lie to the user is not.
    try {
      await enqueueReportJob(id, user.id);
    } catch (jobErr) {
      console.error(`Failed to enqueue report job for session ${id}`, jobErr);
    }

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
