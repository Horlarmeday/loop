'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { StatusBanner } from '@/components/ui/status-banner';
import { ThemeToggle } from '@/components/ui/theme-toggle';

export function ReportPending({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [pollCount, setPollCount] = useState(0);

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const controller = new AbortController();

    async function checkReport() {
      try {
        const res = await fetch(`/api/sessions/${sessionId}/report`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (data.status === 'COMPLETED' || data.status === 'FAILED') {
            router.refresh();
            return;
          }
        }
      } catch {
        if (controller.signal.aborted) return;
        // Continue polling
      }

      setPollCount((c) => c + 1);
      // Poll every 3 seconds
      timeoutId = setTimeout(checkReport, 3000);
    }

    timeoutId = setTimeout(checkReport, 3000);

    return () => {
      controller.abort();
      clearTimeout(timeoutId);
    };
  }, [sessionId, router]);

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
          Evaluation in progress
        </span>
        <ThemeToggle />
      </header>

      <main className="mx-auto w-[min(720px,calc(100%-48px))] max-w-[720px] px-0 py-[clamp(40px,7vh,80px)] outline-none">
        <div className="mb-8">
          <StatusBanner
            title="Your report is being prepared"
            detail="The evaluator is reading your transcript and generating concept-level findings. This usually takes around thirty seconds."
          />
        </div>

        <div className="border-border-subtle border-t pt-8 flex items-center justify-between">
          <span className="text-text-tertiary text-xs">
            Polling for completed report ({pollCount})
          </span>
          <Link
            href="/"
            className="text-text-secondary hover:text-text-primary text-xs font-semibold no-underline"
          >
            Return to dashboard
          </Link>
        </div>
      </main>
    </div>
  );
}
