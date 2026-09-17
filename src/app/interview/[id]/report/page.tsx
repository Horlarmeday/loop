import { notFound } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getReportViewData } from '@/lib/report/service';
import { ReportView } from './report-view';
import { ReportPending } from './report-pending';
import { ReportFailed } from './report-failed';

export const dynamic = 'force-dynamic';

export default async function ReportPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  const data = await getReportViewData(id, user.id);

  if (!data) {
    notFound();
    return null;
  }

  // If report has not been generated yet
  if (!data.hasReport) {
    if (data.jobStatus === 'FAILED') {
      return <ReportFailed />;
    }

    if (data.jobStatus === 'PENDING' || data.jobStatus === 'PROCESSING') {
      return <ReportPending sessionId={id} />;
    }

    notFound();
    return null;
  }

  return <ReportView data={data} />;
}
