'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AccuracyTimelineChart } from '@/components/ui/accuracy-timeline-chart';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { VerdictBadge } from '@/components/ui/verdict-badge';
import { classifyOutcomeMatch } from '@/lib/outcomes/accuracy';
import type {
  PredictionAccuracySummary,
  RealInterviewOutcomeRecord,
} from '@/lib/outcomes/types';
import {
  TOPIC_IDS,
  TOPIC_LABELS,
  topicLabel,
  type TopicId,
} from '@/lib/session/labels';
import type { TopicVerdict } from '@/lib/verdict/types';

const utcDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function formatUtcDate(date: Date | string): string {
  const parsed = date instanceof Date ? date : new Date(date);
  return utcDateFormatter.format(parsed);
}

function todayUtcDateInput(): string {
  return new Date().toISOString().slice(0, 10);
}

function hydrateOutcomeFromJson(
  raw: RealInterviewOutcomeRecord,
): RealInterviewOutcomeRecord {
  return {
    ...raw,
    date: raw.date instanceof Date ? raw.date : new Date(raw.date),
    createdAt:
      raw.createdAt instanceof Date ? raw.createdAt : new Date(raw.createdAt),
    updatedAt:
      raw.updatedAt instanceof Date ? raw.updatedAt : new Date(raw.updatedAt),
  };
}

function hydrateAccuracyFromJson(
  raw: PredictionAccuracySummary,
): PredictionAccuracySummary {
  return {
    ...raw,
    timeline: raw.timeline.map((pt) => ({
      ...pt,
      date: pt.date instanceof Date ? pt.date : new Date(pt.date),
    })),
  };
}

export function OutcomesView({
  initialOutcomes,
  initialAccuracy,
  standingVerdicts,
  initialTopicId,
  error = false,
}: {
  initialOutcomes: RealInterviewOutcomeRecord[];
  initialAccuracy: PredictionAccuracySummary;
  standingVerdicts: TopicVerdict[];
  initialTopicId?: string;
  error?: boolean;
}) {
  const router = useRouter();
  const dateInputId = useId();

  const validInitialTopics: TopicId[] =
    initialTopicId && (TOPIC_IDS as readonly string[]).includes(initialTopicId)
      ? [initialTopicId as TopicId]
      : [];

  const [outcomes, setOutcomes] = useState<RealInterviewOutcomeRecord[]>(() =>
    initialOutcomes.map(hydrateOutcomeFromJson),
  );
  const [accuracy, setAccuracy] = useState<PredictionAccuracySummary>(() =>
    hydrateAccuracyFromJson(initialAccuracy),
  );

  const [selectedTopics, setSelectedTopics] =
    useState<TopicId[]>(validInitialTopics);
  const [dateValue, setDateValue] = useState<string>(() => todayUtcDateInput());
  const [passedChoice, setPassedChoice] = useState<'pass' | 'fail' | null>(
    null,
  );
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    standingVerdict: 'PASS' | 'NOT_READY';
    date: string;
    topicCount: number;
  } | null>(null);

  const verdictByTopic = useMemo(() => {
    const map = new Map<string, TopicVerdict>();
    for (const v of standingVerdicts) {
      map.set(v.topicId, v);
    }
    return map;
  }, [standingVerdicts]);

  const selectedVerdicts = useMemo(
    () =>
      selectedTopics
        .map((tid) => verdictByTopic.get(tid))
        .filter((v): v is TopicVerdict => Boolean(v)),
    [selectedTopics, verdictByTopic],
  );

  const previewCombinedVerdict: 'PASS' | 'NOT_READY' | null =
    selectedVerdicts.length === 0
      ? null
      : selectedVerdicts.every((v) => v.status === 'PASS')
        ? 'PASS'
        : 'NOT_READY';

  function toggleTopic(topicId: TopicId) {
    setFormError(null);
    setConfirmation(null);
    setSelectedTopics((prev) =>
      prev.includes(topicId)
        ? prev.filter((id) => id !== topicId)
        : [...prev, topicId],
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setConfirmation(null);

    if (selectedTopics.length === 0) {
      setFormError('Select at least one topic covered in the interview.');
      return;
    }
    if (!dateValue.trim()) {
      setFormError('Enter the interview date.');
      return;
    }
    if (passedChoice === null) {
      setFormError('Select whether you passed or did not pass.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/outcomes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicIds: selectedTopics,
          date: dateValue,
          passed: passedChoice === 'pass',
          notes: notes.trim() ? notes.trim() : null,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data) {
        const message =
          data && typeof data.error === 'string'
            ? data.error
            : 'Unable to record interview outcome.';
        setFormError(message);
        return;
      }

      if (Array.isArray(data.outcomes)) {
        setOutcomes(data.outcomes.map(hydrateOutcomeFromJson));
      }
      if (data.accuracy) {
        setAccuracy(hydrateAccuracyFromJson(data.accuracy));
      }

      const lockedVerdict: 'PASS' | 'NOT_READY' =
        data.outcome?.standingVerdict === 'PASS' ? 'PASS' : 'NOT_READY';
      setConfirmation({
        standingVerdict: lockedVerdict,
        date: formatUtcDate(data.outcome?.date ?? dateValue),
        topicCount: selectedTopics.length,
      });
      setNotes('');
      setPassedChoice(null);
      router.refresh();
    } catch {
      setFormError('Network error while recording interview outcome.');
    } finally {
      setSubmitting(false);
    }
  }

  const lede = error
    ? 'Real interview outcomes are currently unavailable. Retry to load recorded predictions and accuracy.'
    : 'Record the result of an actual interview against Loop’s standing verdict at that moment. Predictions lock at record time so accuracy cannot drift.';

  const caveatHeadline =
    accuracy.sampleState === 'empty'
      ? 'UNCALIBRATED · N = 0 REAL OUTCOMES'
      : accuracy.sampleState === 'single'
        ? 'UNCALIBRATED · N = 1 REAL OUTCOME'
        : accuracy.sampleState === 'small_sample'
          ? `SMALL SAMPLE · N = ${accuracy.sampleSize} REAL OUTCOMES`
          : `CALIBRATED TRACK RECORD · N = ${accuracy.sampleSize} REAL OUTCOMES`;

  const caveatBody =
    accuracy.sampleState === 'empty'
      ? 'No real interviews have been logged yet. Loop’s readiness verdicts remain unverified until external outcomes are recorded against them.'
      : accuracy.sampleState === 'single'
        ? 'Only 1 real outcome has been recorded. A single outcome is never a meaningful hit rate; calibration requires at least 5 real outcomes.'
        : accuracy.sampleState === 'small_sample'
          ? `${accuracy.sampleSize} of ${accuracy.calibrationThreshold} real outcomes recorded. Early hit rates shift sharply with each new interview; read alongside the sample size.`
          : 'Standing verdicts are frozen at record time and compared against real interview results without post-hoc recomputation.';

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
          Real interview outcomes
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
                Real interview outcomes
              </h1>
              <p className="text-text-secondary m-0 max-w-[64ch] text-[15px] leading-normal">
                {lede}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link
                href="/verdict"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors before:text-text-tertiary before:content-['←']"
              >
                Readiness verdicts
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
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid size-[18px] flex-none place-items-center font-mono text-[11px] font-bold"
                >
                  !
                </span>
                <div>
                  <strong className="block text-sm font-semibold">
                    Real interview outcomes are unavailable.
                  </strong>
                  <span className="mt-1 block text-sm">
                    Recorded entries are preserved. Retry to load the latest
                    accuracy summary.
                  </span>
                </div>
              </div>
              <a
                href="/outcomes"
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
                aria-label="Prediction accuracy summary"
                className="border-border-default grid grid-cols-2 gap-4 border-y py-4 sm:grid-cols-4"
              >
                <div>
                  <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                    Recorded outcomes
                  </span>
                  <span className="text-text-primary mt-1 block font-mono text-base font-semibold tabular-nums">
                    n = {accuracy.sampleSize}
                  </span>
                </div>

                <div>
                  <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                    Prediction accuracy
                  </span>
                  {accuracy.sampleState === 'empty' && (
                    <span className="text-text-secondary mt-1.5 inline-flex items-center gap-2 text-xs font-medium">
                      <span className="unknown-mark" aria-hidden="true" />
                      Not yet measured
                    </span>
                  )}
                  {accuracy.sampleState === 'single' && (
                    <div className="mt-1">
                      <span className="text-text-primary block font-mono text-sm font-semibold tabular-nums">
                        {accuracy.matches} of 1 matched
                      </span>
                      <span className="text-text-tertiary block font-mono text-[11px]">
                        Too early for hit rate · n = 1
                      </span>
                    </div>
                  )}
                  {accuracy.sampleState === 'small_sample' && (
                    <div className="mt-1">
                      <span className="text-text-primary block font-mono text-sm font-semibold tabular-nums">
                        {accuracy.matches} / {accuracy.sampleSize} matched (
                        {accuracy.hitRatePercent}%)
                      </span>
                      <span className="text-text-tertiary block font-mono text-[11px]">
                        Small sample · n = {accuracy.sampleSize}
                      </span>
                    </div>
                  )}
                  {accuracy.sampleState === 'calibrated' && (
                    <div className="mt-1">
                      <span className="text-accent block font-mono text-sm font-semibold tabular-nums">
                        {accuracy.hitRatePercent}% ({accuracy.matches} /{' '}
                        {accuracy.sampleSize})
                      </span>
                      <span className="text-text-tertiary block font-mono text-[11px]">
                        Calibrated · n = {accuracy.sampleSize}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                    False passes
                  </span>
                  <span className="text-text-primary mt-1 block font-mono text-base font-semibold tabular-nums">
                    {accuracy.falsePasses}
                  </span>
                  <span className="text-text-tertiary block text-[11px]">
                    Standing PASS, did not pass
                  </span>
                </div>

                <div>
                  <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                    False not-ready
                  </span>
                  <span className="text-text-primary mt-1 block font-mono text-base font-semibold tabular-nums">
                    {accuracy.falseNotReadies}
                  </span>
                  <span className="text-text-tertiary block text-[11px]">
                    Standing NOT READY, passed
                  </span>
                </div>
              </section>

              {/* Prominent Epistemic Caveat Strip */}
              <div
                role="note"
                aria-label="Prediction accuracy caveat"
                className={`border-border-strong bg-background-sunken rounded-[var(--radius)] border border-l-2 px-3.5 py-3 ${
                  accuracy.sampleState === 'calibrated'
                    ? 'border-l-accent'
                    : 'border-l-border-strong'
                }`}
              >
                <div className="mb-1 flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider uppercase">
                  <span
                    aria-hidden="true"
                    className={
                      accuracy.sampleState === 'calibrated'
                        ? 'text-accent'
                        : 'text-text-primary'
                    }
                  >
                    {accuracy.sampleState === 'calibrated' ? '[✓]' : '[!]'}
                  </span>
                  <span className="text-text-primary">{caveatHeadline}</span>
                </div>
                <p className="text-text-secondary m-0 text-[13px] leading-snug">
                  {caveatBody}
                </p>
              </div>

              {/* Record Outcome Form + Live Standing Verdict Preview */}
              <section
                aria-labelledby="record-outcome-heading"
                className="border-border-default bg-background-raised rounded-[var(--panel-radius)] border p-5"
              >
                <div className="border-border-subtle mb-4 border-b pb-3.5">
                  <h2
                    id="record-outcome-heading"
                    className="text-text-primary m-0 text-[16px] font-semibold tracking-[-0.015em]"
                  >
                    Record a real interview outcome
                  </h2>
                  <p className="text-text-secondary m-0 mt-1 text-[13px]">
                    Loop locks its standing readiness verdict at record time so
                    future sessions cannot rewrite the prediction.
                  </p>
                </div>

                <form
                  aria-label="Record real interview outcome"
                  onSubmit={handleSubmit}
                  className="grid gap-5"
                >
                  <fieldset className="m-0 border-0 p-0">
                    <legend className="text-text-secondary mb-2 text-[13px] font-semibold">
                      Topics covered
                    </legend>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {TOPIC_IDS.map((tid) => {
                        const checked = selectedTopics.includes(tid);
                        const topicVerdict = verdictByTopic.get(tid);
                        return (
                          <label
                            key={tid}
                            className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-[var(--radius)] border px-3 py-2 text-[13px] transition-colors ${
                              checked
                                ? 'border-accent bg-accent-subtle text-text-primary'
                                : 'border-border-default bg-background-sunken text-text-secondary hover:border-border-strong'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 font-medium">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleTopic(tid)}
                                className="accent-accent size-4"
                              />
                              <span>{TOPIC_LABELS[tid]}</span>
                            </span>
                            {topicVerdict && (
                              <span className="text-text-tertiary font-mono text-[10px] uppercase">
                                {topicVerdict.status === 'PASS'
                                  ? 'PASS'
                                  : 'NOT READY'}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  {/* Live Standing Verdict Preview */}
                  <div
                    aria-label="Standing verdict preview"
                    className="border-border-subtle bg-background-sunken rounded-[var(--radius)] border p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                          Standing verdict to lock
                        </span>
                        <span className="text-text-secondary mt-0.5 block text-xs">
                          Captured at record time and never recomputed.
                        </span>
                      </div>
                      {previewCombinedVerdict ? (
                        <VerdictBadge status={previewCombinedVerdict} />
                      ) : (
                        <span className="text-text-tertiary font-mono text-xs">
                          No topics selected
                        </span>
                      )}
                    </div>

                    {selectedVerdicts.length > 0 && (
                      <ul className="border-border-subtle m-0 mt-3 grid list-none gap-2 border-t p-0 pt-2.5">
                        {selectedVerdicts.map((v) => (
                          <li
                            key={v.topicId}
                            className="flex flex-wrap items-baseline justify-between gap-2 text-xs"
                          >
                            <span className="text-text-primary font-medium">
                              {v.topicTitle}
                            </span>
                            <span className="text-text-secondary font-mono text-[11px]">
                              {v.status === 'PASS'
                                ? 'PASS'
                                : `NOT READY — ${v.blockingReason ?? 'Criteria not met'}`}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <label
                        htmlFor={dateInputId}
                        className="text-text-secondary text-[13px] font-semibold"
                      >
                        Interview date
                      </label>
                      <input
                        id={dateInputId}
                        type="date"
                        value={dateValue}
                        onChange={(e) => {
                          setFormError(null);
                          setDateValue(e.target.value);
                        }}
                        className="border-border-default bg-background-sunken text-text-primary focus-visible:outline-focus hover:border-border-strong min-h-11 rounded-[var(--radius)] border px-3 py-2 font-mono text-[13px]"
                      />
                    </div>

                    <fieldset className="m-0 border-0 p-0">
                      <legend className="text-text-secondary mb-2 text-[13px] font-semibold">
                        Actual interview result
                      </legend>
                      <div className="grid grid-cols-2 gap-2.5">
                        <label
                          className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--radius)] border px-3 py-2 text-[13px] font-medium transition-colors ${
                            passedChoice === 'pass'
                              ? 'border-accent bg-accent-subtle text-text-primary'
                              : 'border-border-default bg-background-sunken text-text-secondary hover:border-border-strong'
                          }`}
                        >
                          <input
                            type="radio"
                            name="passed"
                            value="pass"
                            checked={passedChoice === 'pass'}
                            onChange={() => {
                              setFormError(null);
                              setPassedChoice('pass');
                            }}
                            className="accent-accent size-4"
                          />
                          <span>Passed</span>
                        </label>
                        <label
                          className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--radius)] border px-3 py-2 text-[13px] font-medium transition-colors ${
                            passedChoice === 'fail'
                              ? 'border-accent bg-accent-subtle text-text-primary'
                              : 'border-border-default bg-background-sunken text-text-secondary hover:border-border-strong'
                          }`}
                        >
                          <input
                            type="radio"
                            name="passed"
                            value="fail"
                            checked={passedChoice === 'fail'}
                            onChange={() => {
                              setFormError(null);
                              setPassedChoice('fail');
                            }}
                            className="accent-accent size-4"
                          />
                          <span>Did not pass</span>
                        </label>
                      </div>
                    </fieldset>
                  </div>

                  <Field label="What went wrong (optional)">
                    {({ id }) => (
                      <Textarea
                        id={id}
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Note where the interview broke down, e.g. sizing bottlenecks, missed tradeoff, or unassessed edge case."
                      />
                    )}
                  </Field>

                  {formError && (
                    <div
                      role="alert"
                      className="border-danger/40 bg-danger-subtle text-danger rounded-[var(--radius)] border px-3.5 py-2.5 text-[13px]"
                    >
                      {formError}
                    </div>
                  )}

                  {confirmation && (
                    <div
                      role="status"
                      aria-label="Outcome recorded confirmation"
                      className="border-accent/40 bg-accent-subtle text-text-primary rounded-[var(--radius)] border px-3.5 py-2.5 text-[13px]"
                    >
                      Recorded outcome for {confirmation.date} (
                      {confirmation.topicCount} topic
                      {confirmation.topicCount === 1 ? '' : 's'}) against locked
                      standing verdict{' '}
                      <span className="font-mono font-semibold">
                        {confirmation.standingVerdict === 'PASS'
                          ? 'PASS'
                          : 'NOT READY'}
                      </span>
                      .
                    </div>
                  )}

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={submitting}
                    >
                      {submitting ? 'Recording outcome…' : 'Record outcome'}
                    </Button>
                  </div>
                </form>
              </section>

              {/* Accuracy Over Time Chart */}
              <AccuracyTimelineChart accuracy={accuracy} />

              {/* Per-Topic Prediction Record */}
              {accuracy.byTopic.length > 0 && (
                <section
                  aria-labelledby="topic-accuracy-heading"
                  className="border-border-default bg-background-raised rounded-[var(--panel-radius)] border p-5"
                >
                  <h2
                    id="topic-accuracy-heading"
                    className="text-text-primary m-0 mb-3 text-[15px] font-semibold tracking-[-0.01em]"
                  >
                    Prediction record by topic
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-[13px]">
                      <thead>
                        <tr className="border-border-subtle text-text-tertiary border-b font-mono text-[10px] tracking-wider uppercase">
                          <th className="py-2 pr-4 font-semibold">Topic</th>
                          <th className="px-3 py-2 font-semibold">Sample</th>
                          <th className="px-3 py-2 font-semibold">Matched</th>
                          <th className="px-3 py-2 font-semibold">Hit rate</th>
                          <th className="py-2 pl-3 font-semibold">
                            False passes
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {accuracy.byTopic.map((row) => (
                          <tr
                            key={row.topicId}
                            className="border-border-subtle border-b last:border-b-0"
                          >
                            <td className="text-text-primary py-2.5 pr-4 font-medium">
                              {row.topicTitle}
                            </td>
                            <td className="text-text-secondary px-3 py-2.5 font-mono text-xs tabular-nums">
                              n = {row.sampleSize}
                            </td>
                            <td className="text-text-secondary px-3 py-2.5 font-mono text-xs tabular-nums">
                              {row.matches} / {row.sampleSize}
                            </td>
                            <td className="text-text-primary px-3 py-2.5 font-mono text-xs tabular-nums">
                              {row.hitRatePercent !== null
                                ? `${row.hitRatePercent}% (n = ${row.sampleSize})`
                                : 'Too early (n = 1)'}
                            </td>
                            <td className="text-text-secondary py-2.5 pl-3 font-mono text-xs tabular-nums">
                              {row.falsePasses}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Chronological Recorded Outcomes Log */}
              <section
                aria-labelledby="outcomes-log-heading"
                className="border-border-default bg-background-raised rounded-[var(--panel-radius)] border p-5"
              >
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2
                    id="outcomes-log-heading"
                    className="text-text-primary m-0 text-[15px] font-semibold tracking-[-0.01em]"
                  >
                    Recorded outcomes log
                  </h2>
                  <span className="text-text-tertiary font-mono text-[11px] tabular-nums">
                    {outcomes.length} entr{outcomes.length === 1 ? 'y' : 'ies'}
                  </span>
                </div>

                {outcomes.length === 0 ? (
                  <p className="text-text-secondary m-0 border-y border-dashed border-border-default py-6 text-center text-xs">
                    No real interview outcomes recorded yet.
                  </p>
                ) : (
                  <ul
                    className="border-border-default m-0 list-none border-t p-0"
                    aria-label="Recorded real interview outcomes"
                  >
                    {outcomes.map((item) => {
                      const { errorKind } = classifyOutcomeMatch(
                        item.standingVerdict,
                        item.passed,
                      );
                      const classificationLabel =
                        errorKind === 'match'
                          ? 'Matched'
                          : errorKind === 'false_pass'
                            ? 'False pass'
                            : 'False not ready';

                      return (
                        <li
                          key={item.id}
                          className="border-border-subtle grid gap-2.5 border-b py-4 last:border-b-0"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-text-primary font-mono text-xs font-semibold tabular-nums">
                                {formatUtcDate(item.date)}
                              </span>
                              <span
                                aria-hidden="true"
                                className="text-text-tertiary"
                              >
                                ·
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {item.topicIds.map((tid) => (
                                  <span
                                    key={tid}
                                    className="border-border-default bg-background-sunken text-text-secondary rounded-[var(--radius)] border px-2 py-0.5 text-[11px] font-medium"
                                  >
                                    {topicLabel(tid)}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-text-tertiary font-mono text-[10px] uppercase">
                                Captured at record time:
                              </span>
                              <VerdictBadge status={item.standingVerdict} />
                              <span className="border-border-default bg-background-sunken text-text-primary rounded-[var(--radius)] border px-2 py-0.5 font-mono text-[11px] font-medium">
                                {item.passed ? 'Passed' : 'Did not pass'}
                              </span>
                              <span
                                className={`font-mono text-[11px] font-semibold ${
                                  errorKind === 'false_pass'
                                    ? 'text-danger'
                                    : errorKind === 'match'
                                      ? 'text-accent'
                                      : 'text-text-secondary'
                                }`}
                              >
                                {classificationLabel}
                              </span>
                            </div>
                          </div>

                          {item.topicIds.length > 1 && (
                            <div className="text-text-tertiary flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px]">
                              {item.topicIds.map((tid) => {
                                const snap = item.topicVerdicts[tid];
                                return (
                                  <span key={tid}>
                                    {topicLabel(tid)}:{' '}
                                    {snap?.status === 'PASS'
                                      ? 'PASS'
                                      : 'NOT READY'}
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          {item.notes && (
                            <p className="text-text-secondary m-0 text-[13px] leading-relaxed">
                              {item.notes}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
