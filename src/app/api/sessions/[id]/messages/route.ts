import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { enqueueReportJob, processReportJob } from '@/lib/evaluator';
import { advanceInterviewSession, StateMachineError } from '@/lib/interview';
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

    let reportJobId: string | null = null;
    if (result.isCompleted) {
      const job = await enqueueReportJob(id, user.id);
      reportJobId = job.id;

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
    }

    return NextResponse.json(
      {
        messageId: result.userMessage.id,
        sessionId: id,
        role: result.userMessage.role,
        content: result.userMessage.content,
        createdAt: result.userMessage.createdAt,
        phase: result.state.phase,
        isCompleted: result.isCompleted,
        reportJobId,
        tokensIn: result.session.tokensIn,
        tokensOut: result.session.tokensOut,
        costUsd: result.session.costUsd,
        interviewerMessage: result.interviewerMessage
          ? {
              id: result.interviewerMessage.id,
              role: result.interviewerMessage.role,
              content: result.interviewerMessage.content,
              conceptId: result.interviewerMessage.conceptId,
              tokensIn: result.interviewerMessage.tokensIn,
              tokensOut: result.interviewerMessage.tokensOut,
              createdAt: result.interviewerMessage.createdAt,
            }
          : null,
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
