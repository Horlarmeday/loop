import { getCurrentUser } from '@/lib/auth';
import { getDashboardData } from '@/lib/dashboard';
import type { TrendSeriesItem } from '@/lib/dashboard/types';
import { listRealInterviewOutcomes } from '@/lib/outcomes';
import { getUserVerdicts } from '@/lib/verdict';
import { VerdictView, type VerdictTopicItem } from './verdict-view';

export const dynamic = 'force-dynamic';

export interface VerdictPageProps {
  searchParams?: Promise<{ topic?: string }>;
}

export default async function VerdictPage(props: VerdictPageProps) {
  const [user, params] = await Promise.all([
    getCurrentUser(),
    props.searchParams ? props.searchParams : Promise.resolve(undefined),
  ]);

  const activeTopicId = params?.topic;

  let items: VerdictTopicItem[] = [];
  let recordedOutcomeCount = 0;
  let error = false;

  try {
    const [verdicts, dashboardData, outcomes] = await Promise.all([
      getUserVerdicts(user.id),
      getDashboardData(user.id),
      listRealInterviewOutcomes(user.id),
    ]);

    recordedOutcomeCount = outcomes.length;

    const trendMap = new Map<string, TrendSeriesItem>();
    for (const trend of dashboardData.trends) {
      trendMap.set(trend.topicId, trend);
    }

    items = verdicts.map((verdict) => {
      const matchedTrend = trendMap.get(verdict.topicId);
      const trend: TrendSeriesItem = matchedTrend ?? {
        topicId: verdict.topicId,
        topicTitle: verdict.topicTitle,
        sessionCount: 0,
        practiceCount: 0,
        partialCount: 0,
        state: 'empty',
        points: [],
        ariaLabel: `No measured sessions for ${verdict.topicTitle}`,
      };

      return { verdict, trend };
    });
  } catch (err) {
    console.error('Failed to load readiness verdict data', err);
    error = true;
  }

  return (
    <VerdictView
      items={items}
      activeTopicId={activeTopicId}
      recordedOutcomeCount={recordedOutcomeCount}
      error={error}
    />
  );
}
