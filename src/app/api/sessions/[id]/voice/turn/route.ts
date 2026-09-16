import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { enqueueReportJob, processReportJob } from '@/lib/evaluator';
import { recordSpokenTurn } from '@/lib/interview';
import { SessionError } from '@/lib/session';

export const runtime = 'nodejs';

const turnBodySchema = z.object({
  userContent: z.string().optional().default(''),
  interviewerContent: z.string().optional().default(''),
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

  const parseResult = turnBodySchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      {
        error: 'Invalid turn payload',
        issues: parseResult.error.issues,
      },
      { status: 400 },
    );
  }

  const user = await getCurrentUser();

  try {
    const result = await recordSpokenTurn({
      sessionId: id,
      userId: user.id,
      userContent: parseResult.data.userContent,
      interviewerContent: parseResult.data.interviewerContent,
    });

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
          void triggerBackgroundJob();
        }
      } catch (jobErr) {
        console.error(`Failed to enqueue report job for session ${id}`, jobErr);
      }
    }

    return NextResponse.json(
      {
        isCompleted: result.isCompleted,
        userMessageId: result.userMessage?.id ?? null,
        interviewerMessageId: result.interviewerMessage?.id ?? null,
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
            { error: 'Session is not active' },
            { status: 409 },
          );
        case 'EMPTY_CONTENT':
          return NextResponse.json(
            { error: 'Turn content cannot be empty' },
            { status: 400 },
          );
      }
    }

    console.error('Failed to record spoken turn', error);
    return NextResponse.json(
      { error: 'Failed to record spoken turn' },
      { status: 500 },
    );
  }
}
