import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import {
  ReportFeedbackError,
  reportFeedbackInputSchema,
  saveReportFeedback,
} from '@/lib/report';

export const runtime = 'nodejs';

export async function PATCH(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await props.params;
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

    const parsed = reportFeedbackInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid report feedback input',
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const saved = await saveReportFeedback({
      sessionId: id,
      userId: user.id,
      verdict: parsed.data.verdict,
      note: parsed.data.note,
    });

    return NextResponse.json({
      feedback: {
        reportId: saved.reportId,
        sessionId: saved.sessionId,
        verdict: saved.feedbackVerdict,
        note: saved.feedbackNote,
        updatedAt: saved.updatedAt,
      },
    });
  } catch (error) {
    if (error instanceof ReportFeedbackError) {
      if (error.code === 'FORBIDDEN') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    console.error('Failed to save report feedback', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
