import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import {
  getPredictionAccuracyData,
  recordOutcomeInputSchema,
  recordRealInterviewOutcome,
} from '@/lib/outcomes';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || !user.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const data = await getPredictionAccuracyData(user.id);
    return NextResponse.json(data);
  } catch (error) {
    console.error('Failed to load real interview outcomes', error);
    return NextResponse.json(
      { error: 'Failed to load real interview outcomes' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || !user.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body' },
        { status: 400 },
      );
    }

    const parsed = recordOutcomeInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid interview outcome input',
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const outcome = await recordRealInterviewOutcome({
      userId: user.id,
      input: parsed.data,
    });
    const { outcomes, accuracy } = await getPredictionAccuracyData(user.id);

    return NextResponse.json({ outcome, outcomes, accuracy }, { status: 201 });
  } catch (error) {
    console.error('Failed to record real interview outcome', error);
    return NextResponse.json(
      { error: 'Failed to record real interview outcome' },
      { status: 500 },
    );
  }
}
