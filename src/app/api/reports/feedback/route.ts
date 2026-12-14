import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { parseFeedbackSearchParams, queryReportFeedback } from '@/lib/report';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || !user.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(request.url);
    const parsed = parseFeedbackSearchParams(url.searchParams);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid feedback query parameters',
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const data = await queryReportFeedback({
      userId: user.id,
      verdict: parsed.data.verdict,
      topicId: parsed.data.topic,
      hasNote: parsed.data.hasNote,
      includeTranscript: parsed.data.includeTranscript,
      limit: parsed.data.limit,
    });

    return NextResponse.json(data);
  } catch (error) {
    console.error('Failed to query report feedback', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
