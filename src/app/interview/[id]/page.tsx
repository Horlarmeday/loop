import { notFound } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import {
  getSessionWithConfig,
  resumeInterviewSession,
  toRoomView,
} from '@/lib/interview';
import { SessionError } from '@/lib/session';
import { LiveRoom } from './live-room';

export const dynamic = 'force-dynamic';

export default async function InterviewPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  // ! Project before handing anything to the client: props to a client
  // ! component are serialised into the RSC payload and readable in page
  // ! source, so passing the session row would leak the same counters the
  // ! route strips ([[adr-0005]]).
  //
  // ! The fetch is caught, the JSX is not: an error thrown while rendering
  // ! Room escapes a try/catch around it and belongs to an error boundary.
  let view;
  try {
    let session = await getSessionWithConfig(id, user.id);
    if (session.status === 'ABANDONED' && session.resumable) {
      await resumeInterviewSession({ sessionId: id, userId: user.id });
      session = await getSessionWithConfig(id, user.id);
    }
    view = toRoomView(session);
  } catch (error) {
    if (
      error instanceof SessionError &&
      (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN')
    ) {
      // ! Someone else's session is not found, not forbidden: a 403 confirms
      // ! the id exists.
      notFound();
    }

    throw error;
  }

  return <LiveRoom view={view} />;
}
