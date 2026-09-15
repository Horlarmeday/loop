import { getCurrentUser } from '@/lib/auth';
import { getInterviewHistoryData } from '@/lib/dashboard';
import type { HistorySessionItem } from '@/lib/dashboard/types';
import { InterviewHistory } from './interview-history';

export const dynamic = 'force-dynamic';

export default async function HistoryPage() {
  const user = await getCurrentUser();

  let sessions: HistorySessionItem[];
  let error = false;

  try {
    sessions = await getInterviewHistoryData(user.id);
  } catch (err) {
    console.error('Failed to load interview history data', err);
    error = true;
    sessions = [];
  }

  return <InterviewHistory sessions={sessions} error={error} />;
}
