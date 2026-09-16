import Link from 'next/link';
import { Banner } from '@/components/ui/banner';
import { ThemeToggle } from '@/components/ui/theme-toggle';

export function ReportFailed() {
  return (
    <div className="bg-background-base text-text-primary min-h-dvh">
      <header className="border-border-subtle bg-background-base/95 sticky top-0 z-20 grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 border-b px-6 backdrop-blur-md">
        <Link
          href="/"
          className="text-text-primary font-[680] tracking-[-0.025em] no-underline"
        >
          Loop
        </Link>
        <span className="text-text-tertiary truncate text-center font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
          Evaluation failed
        </span>
        <ThemeToggle />
      </header>

      <main className="mx-auto w-[min(720px,calc(100%-48px))] max-w-[720px] px-0 py-[clamp(40px,7vh,80px)] outline-none">
        <Banner
          variant="danger"
          title="Evaluation could not be completed"
          detail="The evaluator hit an unrecoverable error while reading this session. The transcript remains intact and recorded."
          actions={
            <div className="flex gap-4">
              <Link
                href="/"
                className="bg-accent text-background-sunken hover:bg-accent-hover inline-flex min-h-11 items-center justify-center rounded px-4 py-2 text-xs font-semibold no-underline transition-colors"
              >
                Return to dashboard
              </Link>
              <Link
                href="/history"
                className="border-border-default bg-background-raised text-text-primary hover:bg-background-overlay inline-flex min-h-11 items-center justify-center rounded border px-4 py-2 text-xs font-semibold no-underline transition-colors"
              >
                View all sessions
              </Link>
            </div>
          }
        />
      </main>
    </div>
  );
}
