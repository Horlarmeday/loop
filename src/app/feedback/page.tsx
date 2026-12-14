import { getCurrentUser } from '@/lib/auth';
import {
  FEEDBACK_TOPIC_FILTERS,
  FEEDBACK_VERDICT_FILTERS,
  queryReportFeedback,
} from '@/lib/report';
import type {
  ReportFeedbackFilterVerdict,
  ReportFeedbackSet,
} from '@/lib/report/types';
import { FeedbackView } from './feedback-view';

export const dynamic = 'force-dynamic';

export interface FeedbackPageProps {
  searchParams?: Promise<{
    verdict?: string;
    topic?: string;
    hasNote?: string;
  }>;
}

const EMPTY_FEEDBACK_SET: ReportFeedbackSet = {
  summary: {
    totalReports: 0,
    ratedCount: 0,
    agreeCount: 0,
    disagreeCount: 0,
    unratedCount: 0,
    withNotesCount: 0,
    disagreementRatePercent: null,
  },
  items: [],
};

export default async function FeedbackPage(props: FeedbackPageProps) {
  const [user, params] = await Promise.all([
    getCurrentUser(),
    props.searchParams ? props.searchParams : Promise.resolve(undefined),
  ]);

  const rawVerdict = params?.verdict?.trim() ?? '';
  const initialVerdict: ReportFeedbackFilterVerdict = (
    FEEDBACK_VERDICT_FILTERS as readonly string[]
  ).includes(rawVerdict)
    ? (rawVerdict as ReportFeedbackFilterVerdict)
    : 'rated';

  const rawTopic = params?.topic?.trim() ?? '';
  const initialTopic = (FEEDBACK_TOPIC_FILTERS as readonly string[]).includes(
    rawTopic,
  )
    ? rawTopic
    : '';

  const initialHasNote = params?.hasNote === 'true';

  let initialData: ReportFeedbackSet = EMPTY_FEEDBACK_SET;
  let error = false;

  try {
    initialData = await queryReportFeedback({
      userId: user.id,
      verdict: initialVerdict,
      topicId: initialTopic || undefined,
      hasNote: initialHasNote,
    });
  } catch (err) {
    console.error('Failed to load evaluator feedback page', err);
    error = true;
  }

  return (
    <FeedbackView
      initialData={initialData}
      initialFilters={{
        verdict: initialVerdict,
        topic: initialTopic,
        hasNote: initialHasNote,
      }}
      error={error}
    />
  );
}
