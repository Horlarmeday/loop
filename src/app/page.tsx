import { getCurrentUser } from '@/lib/auth';
import { getDashboardData } from '@/lib/dashboard';
import type { DashboardData } from '@/lib/dashboard/types';
import { Dashboard } from './dashboard';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await getCurrentUser();

  let data: DashboardData;
  let error = false;

  try {
    data = await getDashboardData(user.id);
  } catch (err) {
    console.error('Failed to load dashboard data', err);
    error = true;
    data = {
      topicReadiness: {
        measured: [],
        unmeasured: [],
        measuredCount: 0,
        unmeasuredCount: 0,
      },
      recommendation: {
        kind: 'retry',
        eyebrow: 'Next action',
        title: 'Reload the latest evidence',
        description:
          'No recommendation is made from data the dashboard cannot confirm as current.',
        ctaLabel: 'Retry',
        ctaHref: '/',
      },
      trends: [],
      reviewQueue: {
        count: 0,
        dueConcepts: [],
        summaryCopy: 'No concepts are due for review.',
        dimensionNote:
          'Overall scores combine correctness, depth, tradeoffs and communication.',
      },
      isReportPending: false,
    };
  }

  return <Dashboard data={data} error={error} />;
}
