import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { sweepReportJobs } from '@/lib/evaluator';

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

  return crypto.timingSafeEqual(
    Buffer.from(authHeader),
    Buffer.from(expected),
  );
}

async function handleSweep(request: Request) {
  if (!verifyAuthorization(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await sweepReportJobs({ signal: request.signal });
    return NextResponse.json({
      ok: true,
      swept: result.sweptCount,
      completed: result.completedCount,
      failed: result.failedCount,
      errors: result.errors,
    });
  } catch (error) {
    console.error('Failed to execute report job sweep', error);
    return NextResponse.json(
      { error: 'Failed to execute report job sweep' },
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
