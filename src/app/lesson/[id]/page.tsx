import { notFound } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { SessionError } from '@/lib/session/errors';
import { getLessonSession, toLessonView } from '@/lib/tutor';
import { LiveLesson } from './live-lesson';

export const dynamic = 'force-dynamic';

export default async function LessonPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  let view;
  try {
    const { session, state } = await getLessonSession({
      sessionId: id,
      userId: user.id,
    });

    view = toLessonView({
      session,
      state,
      messages: session.messages,
    });
  } catch (error) {
    if (
      error instanceof SessionError &&
      (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN')
    ) {
      notFound();
    }

    throw error;
  }

  return <LiveLesson view={view} />;
}
