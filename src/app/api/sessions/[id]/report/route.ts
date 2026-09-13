import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await props.params;
    const user = await getCurrentUser();

    const session = await prisma.session.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });

    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    if (session.userId !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const [report, job] = await Promise.all([
      prisma.report.findUnique({
        where: { sessionId: id },
      }),
      prisma.reportJob.findUnique({
        where: { sessionId: id },
      }),
    ]);

    if (report) {
      return NextResponse.json({
        status: 'COMPLETED',
        report,
        job: job
          ? {
              id: job.id,
              status: job.status,
              attempts: job.attempts,
              createdAt: job.createdAt,
              updatedAt: job.updatedAt,
            }
          : null,
      });
    }

    if (job) {
      return NextResponse.json({
        status: job.status,
        report: null,
        job: {
          id: job.id,
          status: job.status,
          attempts: job.attempts,
          lastError: job.lastError ? 'Evaluation could not be completed' : null,
          createdAt: job.createdAt,
          updatedAt: job.updatedAt,
        },
      });
    }

    return NextResponse.json(
      {
        status: 'NOT_FOUND',
        report: null,
        job: null,
        message: 'No report or report job found for this session',
      },
      { status: 404 },
    );
  } catch (error) {
    console.error('Failed to get session report', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
