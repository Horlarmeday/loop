'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { TOPIC_IDS, topicLabel } from '@/lib/session/labels';

export interface LessonAutoStartTarget {
  topicId: string;
  topicTitle: string;
  conceptId?: string;
  conceptTitle?: string;
}

export interface LessonLauncherProps {
  autoStart?: LessonAutoStartTarget;
  invalidConcept?: string;
}

type LauncherFailureKind =
  | 'provider-unavailable'
  | 'quota-exhausted'
  | 'unusable-response'
  | 'invalid-request';

interface LauncherFailure {
  kind: LauncherFailureKind;
  retryable: boolean;
}

type LaunchOutcome =
  { ok: true; sessionId: string } | { ok: false; failure: LauncherFailure };

const FAILURE_COPY: Record<
  LauncherFailureKind,
  { title: string; detail: string }
> = {
  'provider-unavailable': {
    title: 'The lesson could not be created.',
    detail: 'Retry when you are ready, or return to the dashboard.',
  },
  'quota-exhausted': {
    title: 'The lesson cannot start yet.',
    detail: 'Usage limit reached. Retry once the limit resets.',
  },
  'unusable-response': {
    title: 'The tutor did not produce a usable opening prompt.',
    detail: 'Retry when you are ready.',
  },
  'invalid-request': {
    title: 'This lesson target is invalid.',
    detail: 'Select a topic below or return to the dashboard.',
  },
};

function mapLaunchFailure(status: number): LauncherFailure {
  if (status === 429) {
    return { kind: 'quota-exhausted', retryable: false };
  }
  if (status === 502) {
    return { kind: 'unusable-response', retryable: true };
  }
  if (status === 400) {
    return { kind: 'invalid-request', retryable: false };
  }
  return { kind: 'provider-unavailable', retryable: true };
}

// ! Deduplicates concurrent mounts (e.g. React StrictMode double-effect in dev)
// ! so one click never spawns two lesson sessions or duplicate LLM calls.
const inFlightLaunches = new Map<string, Promise<LaunchOutcome>>();

function requestLessonCreation(
  key: string,
  payload: { topicId: string; conceptId?: string },
): Promise<LaunchOutcome> {
  const existing = inFlightLaunches.get(key);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<LaunchOutcome> => {
    try {
      const response = await fetch('/api/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        return { ok: false, failure: mapLaunchFailure(response.status) };
      }

      const data = (await response.json()) as { sessionId?: string };
      if (!data.sessionId) {
        return { ok: false, failure: mapLaunchFailure(502) };
      }

      return { ok: true, sessionId: data.sessionId };
    } catch {
      return { ok: false, failure: mapLaunchFailure(503) };
    }
  })().finally(() => {
    inFlightLaunches.delete(key);
  });

  inFlightLaunches.set(key, promise);
  return promise;
}

export function LessonLauncher({
  autoStart,
  invalidConcept,
}: LessonLauncherProps) {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  });

  const [status, setStatus] = useState<'idle' | 'launching' | 'failed'>(() =>
    autoStart ? 'launching' : 'idle',
  );
  const [activeTopicId, setActiveTopicId] = useState<string | null>(
    autoStart?.topicId ?? null,
  );
  const [failure, setFailure] = useState<LauncherFailure | null>(null);
  const [attempt, setAttempt] = useState(0);

  const autoConceptId = autoStart?.conceptId;
  const autoTopicId = autoStart?.topicId;

  useEffect(() => {
    if (!autoTopicId && !autoConceptId) return;

    let cancelled = false;
    const key = autoConceptId
      ? `concept:${autoConceptId}`
      : `topic:${autoTopicId}`;
    const payload = autoConceptId
      ? { conceptId: autoConceptId, topicId: autoTopicId! }
      : { topicId: autoTopicId! };

    void requestLessonCreation(key, payload).then((outcome) => {
      if (cancelled) return;
      if (outcome.ok) {
        routerRef.current.replace(`/lesson/${outcome.sessionId}`);
        return;
      }
      setStatus('failed');
      setFailure(outcome.failure);
    });

    return () => {
      cancelled = true;
    };
  }, [autoConceptId, autoTopicId, attempt]);

  const startTopicLesson = useCallback(
    async (topicId: string) => {
      setStatus('launching');
      setActiveTopicId(topicId);
      setFailure(null);

      const outcome = await requestLessonCreation(`topic:${topicId}`, {
        topicId,
      });

      if (outcome.ok) {
        router.replace(`/lesson/${outcome.sessionId}`);
        return;
      }

      setStatus('failed');
      setFailure(outcome.failure);
    },
    [router],
  );

  const retryLaunch = useCallback(() => {
    if (autoStart) {
      setStatus('launching');
      setFailure(null);
      setAttempt((n) => n + 1);
      return;
    }
    if (activeTopicId) {
      void startTopicLesson(activeTopicId);
    }
  }, [activeTopicId, autoStart, startTopicLesson]);

  const preparingTitle = autoStart?.conceptTitle
    ? `Preparing drill on ${autoStart.conceptTitle}`
    : autoStart
      ? `Preparing ${autoStart.topicTitle} lesson`
      : activeTopicId
        ? `Preparing ${topicLabel(activeTopicId)} lesson`
        : 'Preparing lesson';

  return (
    <div className="bg-background-base text-text-primary flex min-h-dvh flex-col">
      <header className="border-border-subtle bg-background-base/95 sticky top-0 z-20 grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 border-b px-5 backdrop-blur-md sm:px-8">
        <Link
          href="/"
          className="text-text-primary font-[680] tracking-[-0.025em] no-underline"
        >
          Loop
        </Link>
        <span className="text-text-tertiary truncate text-center font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
          Lesson
        </span>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex w-full max-w-[740px] flex-1 flex-col justify-center px-5 py-10 sm:px-8">
        {invalidConcept ? (
          <div className="mb-8">
            <Banner
              variant="danger"
              title="Concept not found."
              detail={`No curriculum concept matches "${invalidConcept}". Choose a topic below or return to the dashboard.`}
              actions={
                <>
                  <Link
                    href="/proficiency"
                    className="border-border-default bg-background-raised text-text-primary hover:bg-background-overlay inline-flex min-h-9 items-center justify-center rounded-[var(--radius)] border px-3 py-1.5 text-xs font-semibold no-underline transition-colors"
                  >
                    View proficiency map
                  </Link>
                  <Link
                    href="/"
                    className="border-border-default bg-background-raised text-text-primary hover:bg-background-overlay inline-flex min-h-9 items-center justify-center rounded-[var(--radius)] border px-3 py-1.5 text-xs font-semibold no-underline transition-colors"
                  >
                    Return to dashboard
                  </Link>
                </>
              }
            />
          </div>
        ) : null}

        {status === 'launching' ? (
          <section
            aria-live="polite"
            className="border-border-default bg-background-raised rounded-[var(--panel-radius)] border p-8 text-center"
          >
            <div className="mb-4 flex justify-center" aria-hidden="true">
              <span className="flex w-24 items-center justify-center gap-[5px]">
                {[0, -0.25, -0.5, -0.25, 0].map((delay, index) => (
                  <i
                    key={index}
                    className="bg-accent ease-instrument block h-0.5 w-3.5 motion-safe:animate-[room-pulse_1.4s_infinite_alternate] motion-reduce:opacity-70"
                    style={{ animationDelay: `${delay}s` }}
                  />
                ))}
              </span>
            </div>
            <h1 className="text-text-primary text-lg font-semibold tracking-[-0.02em]">
              {preparingTitle}
            </h1>
            <p className="text-text-secondary m-0 mt-1.5 text-sm">
              {autoStart?.conceptTitle
                ? `${autoStart.topicTitle} · Opening tutor session`
                : 'Selecting concepts from your current proficiency state'}
            </p>
          </section>
        ) : null}

        {status === 'failed' && failure ? (
          <div className="mb-8">
            <Banner
              variant="danger"
              title={FAILURE_COPY[failure.kind].title}
              detail={FAILURE_COPY[failure.kind].detail}
              actions={
                <>
                  {failure.kind !== 'invalid-request' ? (
                    <Button
                      variant="primary"
                      size="compact"
                      disabled={!failure.retryable}
                      onClick={retryLaunch}
                    >
                      Retry
                    </Button>
                  ) : null}
                  <Link
                    href="/"
                    className="border-border-default bg-background-raised text-text-primary hover:bg-background-overlay inline-flex min-h-9 items-center justify-center rounded-[var(--radius)] border px-3 py-1.5 text-xs font-semibold no-underline transition-colors"
                  >
                    Return to dashboard
                  </Link>
                </>
              }
            />
          </div>
        ) : null}

        {!autoStart && status !== 'launching' ? (
          <section aria-labelledby="lesson-topics-heading">
            <div className="mb-6">
              <span className="text-text-tertiary mb-1.5 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
                Tutor session
              </span>
              <h1
                id="lesson-topics-heading"
                className="text-text-primary mb-2 text-[clamp(22px,3vw,30px)] leading-[1.18] font-bold tracking-[-0.03em]"
              >
                Choose a topic to drill
              </h1>
              <p className="text-text-secondary m-0 max-w-[58ch] text-sm leading-relaxed">
                The tutor adapts per concept: you articulate first on familiar
                material and work through explanations with check-in questions
                on unassessed or weak concepts.
              </p>
            </div>

            <div className="border-border-default divide-border-subtle divide-y border-y">
              {TOPIC_IDS.map((topicId) => (
                <div
                  key={topicId}
                  className="flex items-center justify-between gap-4 py-3.5"
                >
                  <span className="text-text-primary text-[15px] font-medium">
                    {topicLabel(topicId)}
                  </span>
                  <Button
                    variant="secondary"
                    size="compact"
                    onClick={() => void startTopicLesson(topicId)}
                  >
                    Start lesson →
                  </Button>
                </div>
              ))}
            </div>

            <div className="mt-6">
              <Link
                href="/"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-10 items-center gap-2 text-[13px] font-semibold no-underline transition-colors before:text-text-tertiary before:content-['←']"
              >
                Dashboard
              </Link>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
