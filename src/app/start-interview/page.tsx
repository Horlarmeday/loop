import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { StartInterview } from '../start-interview';

export const dynamic = 'force-dynamic';

export interface StartInterviewPageProps {
  searchParams?: Promise<{ topic?: string }>;
}

export default async function StartInterviewPage(
  props: StartInterviewPageProps,
) {
  const user = await getCurrentUser();
  const params = props.searchParams ? await props.searchParams : undefined;
  const initialTopic = params?.topic;

  const [firstSession, baselineSession] = await Promise.all([
    prisma.session.findFirst({
      where: { userId: user.id },
      select: { id: true },
    }),
    prisma.session.findFirst({
      where: {
        userId: user.id,
        baseline: true,
        status: 'COMPLETED',
      },
      select: { id: true },
    }),
  ]);

  return (
    <div
      data-theme="dark"
      className="bg-background-base text-text-primary grid min-h-dvh grid-rows-[auto_minmax(0,1fr)]"
    >
      <header className="border-border-subtle flex min-h-16 items-center gap-4 border-b px-5 py-3 sm:px-12 lg:px-16">
        <Link
          href="/"
          className="font-[650] tracking-[-0.02em] hover:text-text-primary text-text-primary no-underline"
        >
          Loop
        </Link>
        <span className="text-text-tertiary text-xs">Text interview</span>
      </header>
      <main className="grid min-h-0 items-center px-5 py-10 sm:px-12 lg:px-16">
        <div className="mx-auto w-full max-w-[760px]">
          <StartInterview
            key={initialTopic ?? 'default'}
            hasSessions={firstSession !== null}
            hasBaseline={baselineSession !== null}
            activeTopics={user.activeTopics ?? []}
            initialTopic={initialTopic}
          />
        </div>
      </main>
    </div>
  );
}
