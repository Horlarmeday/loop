import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { TOPIC_IDS } from '@/lib/session/labels';
import { getTopicVerdict, getUserVerdicts } from '@/lib/verdict';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || !user.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const topicParam = searchParams.get('topic');

    if (topicParam) {
      if (!(TOPIC_IDS as readonly string[]).includes(topicParam)) {
        return NextResponse.json(
          { error: `Invalid topic id: ${topicParam}` },
          { status: 400 },
        );
      }

      const verdict = await getTopicVerdict(user.id, topicParam);
      return NextResponse.json({ verdict });
    }

    const verdicts = await getUserVerdicts(user.id);
    return NextResponse.json({ verdicts });
  } catch (error) {
    console.error('Failed to retrieve readiness verdicts', error);
    return NextResponse.json(
      { error: 'Failed to retrieve readiness verdicts' },
      { status: 500 },
    );
  }
}
