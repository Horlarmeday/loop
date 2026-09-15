import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { StartInterview } from './start-interview';

export const dynamic = 'force-dynamic';

export default async function DoorwayPage() {
  const user = await getCurrentUser();

  // ! An existence check, not a tally. A session count sits adjacent to the
  // ! performance information this screen must never show, so the number never
  // ! reaches the client — only whether there has ever been one.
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
    // ! data-theme sits here, as it does on the room. The doorway is the room's
    // ! antechamber and crossing a light/dark cut on submit is the jolt the
    // ! design brief names. This only works because globals.css scopes the
    // ! palette to [data-theme='dark'] as well as :root — while every selector
    // ! was :root-only the attribute matched nothing and the room rendered
    // ! light on a light-mode machine (issue #6, X4).
    <div
      data-theme="dark"
      className="bg-background-base text-text-primary grid min-h-dvh grid-rows-[auto_minmax(0,1fr)]"
    >
      <header className="border-border-subtle flex min-h-16 items-center gap-4 border-b px-5 py-3 sm:px-12 lg:px-16">
        <span className="font-[650] tracking-[-0.02em]">Loop</span>
        <span className="text-text-tertiary text-xs">Text interview</span>
      </header>
      <main className="grid min-h-0 items-center px-5 py-10 sm:px-12 lg:px-16">
        <div className="mx-auto w-full max-w-[760px]">
          <StartInterview
            hasSessions={firstSession !== null}
            hasBaseline={baselineSession !== null}
            activeTopics={user.activeTopics ?? []}
          />
        </div>
      </main>
    </div>
  );
}
