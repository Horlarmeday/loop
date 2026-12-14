import { getCurrentUser } from '@/lib/auth';
import { getPredictionAccuracyData } from '@/lib/outcomes';
import type {
  PredictionAccuracySummary,
  RealInterviewOutcomeRecord,
} from '@/lib/outcomes/types';
import { TOPIC_IDS } from '@/lib/session/labels';
import { getUserVerdicts } from '@/lib/verdict';
import type { TopicVerdict } from '@/lib/verdict/types';
import { OutcomesView } from './outcomes-view';

export const dynamic = 'force-dynamic';

export interface OutcomesPageProps {
  searchParams?: Promise<{ topic?: string }>;
}

const EMPTY_ACCURACY: PredictionAccuracySummary = {
  sampleSize: 0,
  sampleState: 'empty',
  calibrationThreshold: 5,
  matches: 0,
  mismatches: 0,
  falsePasses: 0,
  falseNotReadies: 0,
  hitRatePercent: null,
  timeline: [],
  byTopic: [],
};

export default async function OutcomesPage(props: OutcomesPageProps) {
  const [user, params] = await Promise.all([
    getCurrentUser(),
    props.searchParams ? props.searchParams : Promise.resolve(undefined),
  ]);

  const rawTopic = params?.topic;
  const initialTopicId =
    rawTopic && (TOPIC_IDS as readonly string[]).includes(rawTopic)
      ? rawTopic
      : undefined;

  let initialOutcomes: RealInterviewOutcomeRecord[] = [];
  let initialAccuracy: PredictionAccuracySummary = EMPTY_ACCURACY;
  let standingVerdicts: TopicVerdict[] = [];
  let error = false;

  try {
    const [accuracyData, verdicts] = await Promise.all([
      getPredictionAccuracyData(user.id),
      getUserVerdicts(user.id, undefined, { includeAllTopics: true }),
    ]);

    initialOutcomes = accuracyData.outcomes;
    initialAccuracy = accuracyData.accuracy;
    standingVerdicts = verdicts;
  } catch (err) {
    console.error('Failed to load real interview outcomes page', err);
    error = true;
  }

  return (
    <OutcomesView
      initialOutcomes={initialOutcomes}
      initialAccuracy={initialAccuracy}
      standingVerdicts={standingVerdicts}
      initialTopicId={initialTopicId}
      error={error}
    />
  );
}
