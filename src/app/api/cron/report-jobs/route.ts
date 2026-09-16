import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { sweepReportJobs } from '@/lib/evaluator';
import { sweepAbandonedSessions } from '@/lib/session/sweep';

export const runtime = 'nodejs';
export const maxDuration = 300;

function verifyAuthorization(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    // In production, require CRON_SECRET to be configured (fail closed)
    return process.env.NODE_ENV !== 'production';
  }

  const authHeader = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${cronSecret}`;

  if (authHeader.length !== expected.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(authHeader), Buffer.from(expected));
}

async function handleSweep(request: Request) {
  if (!verifyAuthorization(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // 1. Run abandonment sweep first so newly abandoned sessions meeting the threshold
    //    produce ReportJobs that the subsequent sweepReportJobs picks up in the same tick.
    const abandonmentResult = await sweepAbandonedSessions({
      signal: request.signal,
    });

    const reportJobsResult = await sweepReportJobs({ signal: request.signal });

    return NextResponse.json({
      ok: true,
      abandoned: {
        swept: abandonmentResult.sweptCount,
        evaluated: abandonmentResult.evaluatedCount,
        errors: abandonmentResult.errors,
      },
      reports: {
        swept: reportJobsResult.sweptCount,
        completed: reportJobsResult.completedCount,
        failed: reportJobsResult.failedCount,
        errors: reportJobsResult.errors,
      },
      // Backward compatibility fields
      swept: reportJobsResult.sweptCount,
      completed: reportJobsResult.completedCount,
      failed: reportJobsResult.failedCount,
      errors: [...abandonmentResult.errors, ...reportJobsResult.errors],
    });
  } catch (error) {
    console.error('Failed to execute cron sweep', error);
    return NextResponse.json(
      { error: 'Failed to execute cron sweep' },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  return handleSweep(request);
}

export async function POST(request: Request) {
  return handleSweep(request);
}
