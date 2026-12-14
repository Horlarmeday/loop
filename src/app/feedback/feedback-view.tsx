'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { SessionMarker } from '@/components/ui/session-marker';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import type {
  ReportFeedbackFilterVerdict,
  ReportFeedbackSet,
} from '@/lib/report/types';
import { TOPIC_IDS, TOPIC_LABELS } from '@/lib/session/labels';

export interface FeedbackFilters {
  verdict: ReportFeedbackFilterVerdict;
  topic: string;
  hasNote: boolean;
}

function buildFeedbackApiQuery(
  filters: FeedbackFilters,
  includeTranscript = false,
): string {
  const params = new URLSearchParams();
  params.set('verdict', filters.verdict);
  if (filters.topic) {
    params.set('topic', filters.topic);
  }
  if (filters.hasNote) {
    params.set('hasNote', 'true');
  }
  if (includeTranscript) {
    params.set('includeTranscript', 'true');
  }
  return params.toString();
}

function buildBrowserUrl(filters: FeedbackFilters): string {
  const params = new URLSearchParams();
  if (filters.verdict !== 'rated') {
    params.set('verdict', filters.verdict);
  }
  if (filters.topic) {
    params.set('topic', filters.topic);
  }
  if (filters.hasNote) {
    params.set('hasNote', 'true');
  }
  const qs = params.toString();
  return qs ? `/feedback?${qs}` : '/feedback';
}

function emptyFilterMessage(filters: FeedbackFilters): string {
  const verdictText =
    filters.verdict === 'disagree'
      ? 'disagreed reports'
      : filters.verdict === 'agree'
        ? 'agreed reports'
        : filters.verdict === 'unrated'
          ? 'unrated reports'
          : filters.verdict === 'rated'
            ? 'rated reports'
            : 'reports';
  return `No ${verdictText} match this filter.`;
}

export function FeedbackView({
  initialData,
  initialFilters,
  error = false,
}: {
  initialData: ReportFeedbackSet;
  initialFilters: FeedbackFilters;
  error?: boolean;
}) {
  const topicSelectId = useId();
  const hasNoteId = useId();

  const [data, setData] = useState<ReportFeedbackSet>(initialData);
  const [filters, setFilters] = useState<FeedbackFilters>(initialFilters);
  const [loading, setLoading] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  async function applyFilters(nextFilters: FeedbackFilters) {
    setFilters(nextFilters);
    setFetchError(null);
    setLoading(true);

    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', buildBrowserUrl(nextFilters));
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++requestSeqRef.current;

    try {
      const response = await fetch(
        `/api/reports/feedback?${buildFeedbackApiQuery(nextFilters)}`,
        { signal: controller.signal },
      );

      const payload = await response.json().catch(() => null);
      if (seq !== requestSeqRef.current) {
        return;
      }

      if (
        !response.ok ||
        !payload ||
        !payload.summary ||
        !Array.isArray(payload.items)
      ) {
        const message =
          payload && typeof payload.error === 'string'
            ? payload.error
            : 'Unable to load evaluator feedback.';
        setFetchError(message);
        return;
      }

      setData(payload as ReportFeedbackSet);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (seq !== requestSeqRef.current) {
        return;
      }
      setFetchError('Network error while querying evaluator feedback.');
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }

  const { summary, items } = data;
  const exportHref = `/api/reports/feedback?${buildFeedbackApiQuery(filters, true)}`;

  const verdictTabs: Array<{
    id: ReportFeedbackFilterVerdict;
    label: string;
    count: number;
  }> = [
    { id: 'rated', label: 'All rated', count: summary.ratedCount },
    { id: 'disagree', label: 'Disagreed', count: summary.disagreeCount },
    { id: 'agree', label: 'Agreed', count: summary.agreeCount },
    { id: 'unrated', label: 'Unrated', count: summary.unratedCount },
    { id: 'all', label: 'All', count: summary.totalReports },
  ];

  const lede = error
    ? 'Evaluator feedback is currently unavailable. Retry to load recorded verdicts and notes.'
    : 'Every report rating pairs an interview transcript with the evaluator judgement and your assessment. Filter disagreed reports to inspect where the rubric drifted.';

  return (
    <div className="bg-background-base text-text-primary min-h-dvh">
      {/* Shell Header */}
      <header className="border-border-subtle bg-background-base/95 sticky top-0 z-20 grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 border-b px-6 backdrop-blur-md">
        <Link
          href="/"
          className="text-text-primary font-[680] tracking-[-0.025em] no-underline"
        >
          Loop
        </Link>
        <span className="text-text-tertiary truncate text-center font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
          Evaluator feedback
        </span>
        <ThemeToggle />
      </header>

      {/* Surface */}
      <div className="min-h-[calc(100dvh-57px)]">
        <main
          className="mx-auto w-[min(1080px,calc(100%-48px))] max-w-[1080px] px-0 py-[clamp(40px,7vh,80px)] pb-[72px] outline-none"
          tabIndex={-1}
        >
          <header className="mb-8 flex flex-wrap items-end justify-between gap-6 max-[720px]:grid max-[720px]:gap-3.5">
            <div>
              <span className="text-text-tertiary mb-1.5 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
                Ground truth
              </span>
              <h1 className="text-text-primary mb-2 text-[clamp(25px,3vw,36px)] leading-[1.15] font-bold tracking-[-0.035em]">
                Evaluator feedback
              </h1>
              <p className="text-text-secondary m-0 max-w-[64ch] text-[15px] leading-normal">
                {lede}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link
                href="/history"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors before:text-text-tertiary before:content-['←']"
              >
                History
              </Link>
              <Link
                href="/"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors before:text-text-tertiary before:content-['←']"
              >
                Dashboard
              </Link>
            </div>
          </header>

          {error && (
            <div
              className="border-danger/30 bg-danger-subtle text-danger mb-6 flex flex-wrap items-center justify-between gap-4 rounded-[var(--panel-radius)] border p-4"
              role="alert"
            >
              <div>
                <strong className="block text-sm font-semibold">
                  Evaluator feedback is unavailable.
                </strong>
                <span className="mt-1 block text-sm">
                  Saved feedback ratings are preserved. Retry to load the set.
                </span>
              </div>
              <a
                href="/feedback"
                className="border-danger/50 text-danger hover:bg-danger/10 inline-flex min-h-9 items-center justify-center rounded-[var(--radius)] border px-3.5 py-1.5 text-[13px] font-semibold no-underline transition-colors"
              >
                Retry
              </a>
            </div>
          )}

          {!error && (
            <div className="grid gap-6">
              {/* 4-cell Summary Telemetry Strip */}
              <section
                aria-label="Evaluator feedback summary"
                className="border-border-default grid grid-cols-2 gap-4 border-y py-4 sm:grid-cols-4"
              >
                <div>
                  <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                    Rated reports
                  </span>
                  <span className="text-text-primary mt-1 block font-mono text-base font-semibold tabular-nums">
                    {summary.ratedCount} / {summary.totalReports}
                  </span>
                  <span className="text-text-tertiary block font-mono text-[11px]">
                    {summary.unratedCount} unrated
                  </span>
                </div>

                <div>
                  <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                    Disagreed
                  </span>
                  <span className="text-text-primary mt-1 block font-mono text-base font-semibold tabular-nums">
                    {summary.disagreeCount}
                  </span>
                  <span className="text-text-tertiary block font-mono text-[11px]">
                    {summary.ratedCount === 0
                      ? 'Not yet measured'
                      : summary.ratedCount === 1
                        ? 'Too early for rate · n = 1'
                        : `${summary.disagreementRatePercent}% of rated`}
                  </span>
                </div>

                <div>
                  <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                    Agreed
                  </span>
                  <span className="text-text-primary mt-1 block font-mono text-base font-semibold tabular-nums">
                    {summary.agreeCount}
                  </span>
                </div>

                <div>
                  <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                    With notes
                  </span>
                  <span className="text-text-primary mt-1 block font-mono text-base font-semibold tabular-nums">
                    {summary.withNotesCount}
                  </span>
                </div>
              </section>

              {/* Query & Filter Bar */}
              <section
                aria-label="Filter evaluator feedback"
                className="border-border-subtle flex flex-wrap items-center justify-between gap-4 border-b pb-4"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {verdictTabs.map((tab) => {
                    const active = filters.verdict === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          void applyFilters({ ...filters, verdict: tab.id })
                        }
                        className={[
                          'inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius)] border px-3 py-1.5 text-xs font-semibold transition-colors',
                          'focus-visible:outline-focus focus-visible:outline-2 focus-visible:outline-offset-2',
                          active
                            ? 'border-accent bg-accent-subtle text-accent'
                            : 'border-border-default bg-background-raised text-text-secondary hover:border-border-strong hover:text-text-primary',
                        ].join(' ')}
                      >
                        <span>{tab.label}</span>
                        <span className="font-mono text-[11px] tabular-nums opacity-80">
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor={topicSelectId}
                      className="text-text-tertiary font-mono text-[10px] font-semibold tracking-wider uppercase"
                    >
                      Topic
                    </label>
                    <select
                      id={topicSelectId}
                      value={filters.topic}
                      onChange={(e) =>
                        void applyFilters({ ...filters, topic: e.target.value })
                      }
                      className="border-border-default bg-background-sunken text-text-primary min-h-9 rounded-[var(--radius)] border px-2.5 py-1 text-xs font-medium"
                    >
                      <option value="">All topics</option>
                      {TOPIC_IDS.map((tid) => (
                        <option key={tid} value={tid}>
                          {TOPIC_LABELS[tid]}
                        </option>
                      ))}
                      <option value="baseline">Baseline interview</option>
                    </select>
                  </div>

                  <label
                    htmlFor={hasNoteId}
                    className="text-text-secondary inline-flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium select-none"
                  >
                    <input
                      id={hasNoteId}
                      type="checkbox"
                      checked={filters.hasNote}
                      onChange={(e) =>
                        void applyFilters({
                          ...filters,
                          hasNote: e.target.checked,
                        })
                      }
                      className="accent-accent size-4 rounded"
                    />
                    <span>Notes only</span>
                  </label>

                  <a
                    href={exportHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="border-border-default bg-background-raised text-text-primary hover:bg-background-overlay inline-flex min-h-9 items-center rounded-[var(--radius)] border px-3 py-1.5 font-mono text-[11px] font-semibold no-underline transition-colors"
                  >
                    Export JSON (with transcripts)
                  </a>
                </div>
              </section>

              {fetchError && (
                <div
                  role="alert"
                  className="border-danger/30 bg-danger-subtle text-danger rounded-[var(--radius)] border px-3.5 py-2.5 text-xs font-medium"
                >
                  {fetchError}
                </div>
              )}

              {/* Feedback Results List */}
              {items.length === 0 ? (
                <section className="border-border-default grid min-h-[28vh] content-center justify-items-start border-y border-dashed py-10">
                  <h2 className="text-text-primary mb-1.5 text-lg font-bold">
                    {emptyFilterMessage(filters)}
                  </h2>
                  <p className="text-text-secondary m-0 max-w-[54ch] text-sm">
                    Rate completed reports directly on the report screen to
                    build a queryable evaluation set.
                  </p>
                </section>
              ) : (
                <div
                  className={`border-border-default border-y divide-y divide-border-subtle ${loading ? 'opacity-70' : ''}`}
                  role="list"
                  aria-busy={loading}
                >
                  {items.map((item) => (
                    <article
                      key={item.reportId}
                      role="listitem"
                      className="py-5"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <VerdictPill verdict={item.feedbackVerdict} />
                          <strong className="text-text-primary text-[14px] font-semibold">
                            {item.topicTitle}
                          </strong>
                          <SessionMarker sessionClass={item.sessionClass} />
                          <span className="text-text-tertiary text-xs">
                            {item.dateLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-text-secondary font-mono text-xs tabular-nums">
                            {item.overallScore} / 10
                          </span>
                          <span className="text-text-tertiary hidden font-mono text-[11px] tabular-nums sm:inline">
                            C:{item.dimensionScores.correctness} · D:
                            {item.dimensionScores.depth} · T:
                            {item.dimensionScores.tradeoffs} · M:
                            {item.dimensionScores.communication}
                          </span>
                          <Link
                            href={`/interview/${item.sessionId}/report`}
                            className="text-text-secondary hover:text-text-primary font-mono text-xs font-semibold no-underline transition-colors"
                          >
                            Open report →
                          </Link>
                        </div>
                      </div>

                      <p className="text-text-primary m-0 max-w-[68ch] text-[14px] leading-relaxed">
                        {item.takeaway}
                      </p>

                      {item.feedbackNote && (
                        <div className="border-border-strong bg-background-sunken mt-3 max-w-[68ch] border-l-2 px-3.5 py-2.5">
                          <span className="text-text-tertiary mb-1 block font-mono text-[10px] font-semibold tracking-wider uppercase">
                            Your note
                          </span>
                          <p className="text-text-secondary m-0 whitespace-pre-wrap text-[13px] leading-relaxed">
                            {item.feedbackNote}
                          </p>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function VerdictPill({ verdict }: { verdict: boolean | null }) {
  if (verdict === false) {
    return (
      <span className="border-danger/45 bg-danger-subtle text-danger rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase">
        Disagreed
      </span>
    );
  }
  if (verdict === true) {
    return (
      <span className="border-accent/45 bg-accent-subtle text-accent rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase">
        Agreed
      </span>
    );
  }
  return (
    <span className="border-border-default bg-background-sunken text-text-tertiary rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase">
      Unrated
    </span>
  );
}
