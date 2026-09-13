import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { enqueueReportJob, processReportJob } from '@/lib/evaluator';
import {
  advanceInterviewSession,
  StateMachineError,
  toTurnView,
} from '@/lib/interview';
import { ModelResponseError, ModelUnavailableError } from '@/lib/model/types';
import { SessionError } from '@/lib/session';

export const runtime = 'nodejs';
export const maxDuration = 300;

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
    const result = await advanceInterviewSession({
      sessionId: id,
      userId: user.id,
      content: parseResult.data.content,
      signal: request.signal,
    });

    // ! Queueing must not fail the turn. Everything advanceInterviewSession
    // ! writes — both messages, the spend increments, the COMPLETED status — has
    // ! already committed by the time this runs, so letting a throw reach the
    // ! catch below discards a turn Postgres has accepted: the room paints a
    // ! retryable banner and the user resubmits an answer that is already
    // ! persisted, writing it twice. The report is recoverable by the ADR-0008
    // ! sweep; a turn the user has to retype is not.
    if (result.isCompleted) {
      try {
        const job = await enqueueReportJob(id, user.id);

        const triggerBackgroundJob = async () => {
          try {
            await processReportJob(job.id);
          } catch (jobErr) {
            console.error(
              `Failed background report job processing for session ${id}`,
              jobErr,
            );
          }
        };

        try {
          after(triggerBackgroundJob);
        } catch {
          // In unit test harnesses outside Next.js request context, trigger asynchronously
          void triggerBackgroundJob();
        }
      } catch (jobErr) {
        console.error(`Failed to enqueue report job for session ${id}`, jobErr);
      }
    }

    // ! Projected, never the raw result. This path shipped `phase` verbatim —
    // ! the value isFollowUp exists to reduce to a boolean — alongside running
    // ! token counts and cost, all of which the room must not show or infer.
    //
    // ! The report job id is deliberately not returned. Nothing reads it — the
    // ! room only learns the interview is over and says the report is being
    // ! prepared — and adding an unread field reopens the habit of returning the
    // ! raw result, which is how the phase and the spend leaked in the first
    // ! place. The job is still enqueued and processed above.
    return NextResponse.json(toTurnView(result), { status: 201 });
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

    if (error instanceof StateMachineError) {
      const message =
        error.code === 'LIMIT_EXCEEDED'
          ? 'Turn or probe limit exceeded for this question'
          : 'Invalid session state transition';
      return NextResponse.json({ error: message }, { status: 400 });
    }

    if (error instanceof ModelUnavailableError) {
      return NextResponse.json(
        {
          error: error.quotaExhausted
            ? 'Model quota exhausted, retry later'
            : 'Model provider is temporarily unavailable',
          provider: error.provider,
          model: error.model,
          retryAfterSeconds: error.retryAfterSeconds,
        },
        {
          status: error.quotaExhausted ? 429 : 503,
          headers: error.retryAfterSeconds
            ? { 'Retry-After': String(error.retryAfterSeconds) }
            : undefined,
        },
      );
    }

    if (error instanceof ModelResponseError) {
      return NextResponse.json(
        {
          error: 'Interviewer model produced an unusable response',
          provider: error.provider,
          model: error.model,
        },
        { status: 502 },
      );
    }

    console.error('Failed to advance interview turn', error);
    return NextResponse.json(
      { error: 'Failed to record answer' },
      { status: 500 },
    );
  }
}
