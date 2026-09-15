'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { PracticeMarker } from '@/components/ui/practice-marker';
import {
  LENGTH_LABELS,
  PRACTICE_COST,
  STYLE_LABELS,
  TOPIC_IDS,
  TOPIC_LABELS,
} from '@/lib/session/labels';
import type { SessionLength, SessionStyle } from '@/lib/session/types';

// ! Glosses, not a ramp. "Tough" and "Deep" are the two most likely to be read
// ! as difficulty; they name a kind of interviewer and a duration. Nothing here
// ! is ordered, numbered or scaled ([[adr-0009]]).
const STYLE_GLOSS: Record<SessionStyle, string> = {
  startup: 'Ambiguous prompts, practical trade-offs',
  'big tech': 'Structured loops, explicit constraints',
  tough: 'Terse interviewer, persistent probes',
};

const LENGTH_GLOSS: Record<SessionLength, string> = {
  quick: 'One focused problem, concise scope',
  standard: 'Broader exploration of one problem',
  deep: 'Sustained exploration of decisions',
};

const STYLES = Object.keys(STYLE_LABELS) as SessionStyle[];
const LENGTHS = Object.keys(LENGTH_LABELS) as SessionLength[];

type FailureKind =
  'provider-unavailable' | 'quota-exhausted' | 'unusable-response';

// ! The room's vocabulary, deliberately: the doorway and the room fail against
// ! the same provider and must not read as two different products doing it.
const FAILURE_COPY: Record<FailureKind, { title: string; detail: string }> = {
  'provider-unavailable': {
    title: 'The interview could not be created.',
    detail: 'Your selections are unchanged. Retry when you are ready.',
  },
  'quota-exhausted': {
    title: 'The interview cannot start yet.',
    detail: 'Your selections are unchanged. Retry once the usage limit resets.',
  },
  'unusable-response': {
    title: 'The interviewer did not produce a usable first question.',
    detail: 'Your selections are unchanged. Retry when you are ready.',
  },
};

// ! 400 is absent on purpose. With a fixed option set and ids on the wire, a
// ! rejected config means this form posted something the .strict() schema
// ! refuses — a defect here, not a condition the user can act on. It takes the
// ! generic copy rather than reassuring "try again" wording that normalises it.
function toFailure(status: number): { kind: FailureKind; retryable: boolean } {
  if (status === 429) return { kind: 'quota-exhausted', retryable: false };
  if (status === 502) return { kind: 'unusable-response', retryable: true };
  return { kind: 'provider-unavailable', retryable: true };
}

type Phase =
  | { status: 'idle' }
  | { status: 'starting' }
  | { status: 'failed'; kind: FailureKind; retryable: boolean };

/**
 * One radio group. A fieldset/legend so a screen reader announces a set, and
 * the input wrapped by its label so an unpaired control is not expressible.
 */
function Choices<T extends string>({
  legend,
  name,
  options,
  labels,
  gloss,
  value,
  onChange,
  disabled,
  columns,
}: {
  legend: string;
  name: string;
  options: readonly T[];
  labels: Record<T, string>;
  gloss?: Record<T, string>;
  value: T;
  onChange: (next: T) => void;
  disabled: boolean;
  columns: 2 | 3;
}) {
  return (
    <fieldset className="min-w-0 border-0 p-0" disabled={disabled}>
      <legend className="text-text-secondary mb-2 w-full font-mono text-[11px] leading-4 font-semibold tracking-[0.05em] uppercase">
        {legend}
      </legend>
      <div
        className={[
          'border-border-default grid border-y',
          columns === 2
            ? 'grid-cols-1 min-[620px]:grid-cols-2'
            : 'grid-cols-1 min-[620px]:grid-cols-3',
        ].join(' ')}
      >
        {options.map((option, index) => {
          const checked = option === value;
          return (
            <label
              key={option}
              className={[
                'border-border-subtle relative grid min-h-[52px] grid-cols-[auto_minmax(0,1fr)] items-start gap-3 p-3',
                index > 0 ? 'border-t min-[620px]:border-t-0' : '',
                columns === 2 && index % 2 === 0 ? 'min-[620px]:border-r' : '',
                columns === 2 && index >= 2 ? 'min-[620px]:border-t' : '',
                columns === 3 && index > 0 ? 'min-[620px]:border-l' : '',
                checked ? 'bg-accent-subtle' : '',
                disabled ? 'cursor-default opacity-65' : 'cursor-pointer',
                'focus-within:outline-focus focus-within:outline-2 focus-within:outline-offset-2',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <input
                type="radio"
                name={name}
                value={option}
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(option)}
                className="accent-accent mt-[3px] size-4"
              />
              <span className="grid gap-0.5">
                <strong
                  className={[
                    'block text-sm font-[560]',
                    checked ? 'text-accent-hover' : 'text-text-primary',
                  ].join(' ')}
                >
                  {labels[option]}
                </strong>
                {gloss ? (
                  <small className="text-text-tertiary block text-[11px] leading-[1.45]">
                    {gloss[option]}
                  </small>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * One checkbox group for selecting active topics during onboarding.
 */
function TopicCheckboxes({
  options,
  labels,
  selected,
  onChange,
  disabled,
}: {
  options: readonly string[];
  labels: Record<string, string>;
  selected: string[];
  onChange: (next: string[]) => void;
  disabled: boolean;
}) {
  function toggle(option: string) {
    if (selected.includes(option)) {
      onChange(selected.filter((item) => item !== option));
    } else {
      onChange([...selected, option]);
    }
  }

  return (
    <fieldset className="min-w-0 border-0 p-0" disabled={disabled}>
      <legend className="text-text-secondary mb-2 w-full font-mono text-[11px] leading-4 font-semibold tracking-[0.05em] uppercase">
        Active topics
      </legend>
      <div className="border-border-default grid grid-cols-1 border-y min-[620px]:grid-cols-2">
        {options.map((option, index) => {
          const checked = selected.includes(option);
          return (
            <label
              key={option}
              className={[
                'border-border-subtle relative grid min-h-[52px] grid-cols-[auto_minmax(0,1fr)] items-start gap-3 p-3',
                index > 0 ? 'border-t min-[620px]:border-t-0' : '',
                index % 2 === 0 ? 'min-[620px]:border-r' : '',
                index >= 2 ? 'min-[620px]:border-t' : '',
                checked ? 'bg-accent-subtle' : '',
                disabled ? 'cursor-default opacity-65' : 'cursor-pointer',
                'focus-within:outline-focus focus-within:outline-2 focus-within:outline-offset-2',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <input
                type="checkbox"
                name="activeTopics"
                value={option}
                checked={checked}
                disabled={disabled}
                onChange={() => toggle(option)}
                className="accent-accent mt-[3px] size-4"
              />
              <span className="grid gap-0.5">
                <strong
                  className={[
                    'block text-sm font-[560]',
                    checked ? 'text-accent-hover' : 'text-text-primary',
                  ].join(' ')}
                >
                  {labels[option] ?? option}
                </strong>
              </span>
            </label>
          );
        })}
      </div>
      {selected.length === 0 ? (
        <small className="text-text-tertiary mt-2 block text-[12px]">
          Select at least one topic to establish your baseline.
        </small>
      ) : null}
    </fieldset>
  );
}

export function StartInterview({
  hasSessions = false,
  hasBaseline = true,
  activeTopics = [],
  initialTopic,
}: {
  hasSessions?: boolean;
  hasBaseline?: boolean;
  activeTopics?: string[];
  initialTopic?: string;
}) {
  const router = useRouter();
  const practiceCostId = useId();
  const alertRef = useRef<HTMLDivElement>(null);

  const matchedTopics = TOPIC_IDS.filter((t) => activeTopics.includes(t));
  const availableTopics = matchedTopics.length > 0 ? matchedTopics : TOPIC_IDS;

  const resolvedInitialTopic =
    initialTopic &&
    (availableTopics as readonly string[]).includes(initialTopic)
      ? initialTopic
      : availableTopics.includes('system-design')
        ? 'system-design'
        : availableTopics[0];

  const [topic, setTopic] = useState<string>(resolvedInitialTopic);
  const [selectedTopics, setSelectedTopics] = useState<string[]>(
    activeTopics.length > 0 ? activeTopics : [...TOPIC_IDS],
  );
  const [style, setStyle] = useState<SessionStyle>('big tech');
  const [length, setLength] = useState<SessionLength>('standard');
  const [practice, setPractice] = useState(false);
  const [phase, setPhase] = useState<Phase>({ status: 'idle' });

  const starting = phase.status === 'starting';
  const failure = phase.status === 'failed' ? phase : null;

  // ! The banner takes focus when it appears, so a keyboard user is not left
  // ! at the bottom of a form whose submit silently changed meaning to Retry.
  useEffect(() => {
    if (failure) alertRef.current?.focus();
  }, [failure]);

  async function start() {
    // ! Guarded here rather than only on the disabled button: Enter submits
    // ! from anywhere on the screen, and a second submit in flight would create
    // ! a second session and strand the first.
    if (starting) return;

    if (!hasBaseline) {
      if (selectedTopics.length === 0) return;
      setPhase({ status: 'starting' });

      try {
        const topicsRes = await fetch('/api/user/topics', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ activeTopics: selectedTopics }),
        });

        if (!topicsRes.ok) {
          setPhase({ status: 'failed', ...toFailure(topicsRes.status) });
          return;
        }

        const response = await fetch('/api/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            baseline: true,
            activeTopics: selectedTopics,
          }),
        });

        if (!response.ok) {
          setPhase({ status: 'failed', ...toFailure(response.status) });
          return;
        }

        const data = (await response.json()) as { sessionId: string };
        router.push(`/interview/${data.sessionId}`);
      } catch {
        setPhase({ status: 'failed', ...toFailure(0) });
      }
      return;
    }

    setPhase({ status: 'starting' });

    try {
      const response = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, style, length, practice }),
      });

      if (!response.ok) {
        setPhase({ status: 'failed', ...toFailure(response.status) });
        return;
      }

      const data = (await response.json()) as { sessionId: string };
      // ! Stays in `starting` across the navigation. Returning to idle first
      // ! would flash an answerable form over a session that already exists.
      router.push(`/interview/${data.sessionId}`);
    } catch {
      // ! Never the caught value: the exception text is not ours to render.
      setPhase({ status: 'failed', ...toFailure(0) });
    }
  }

  return (
    <>
      {!hasSessions && !failure ? (
        <div className="border-border-subtle text-text-secondary mb-5 flex items-center gap-3 border-b pb-4 text-[13px]">
          <span
            aria-hidden="true"
            className="border-border-strong block size-2 border"
          />
          No interviews yet.
        </div>
      ) : null}

      {failure ? (
        <div ref={alertRef} tabIndex={-1} className="mb-6 outline-none">
          <Banner
            title={FAILURE_COPY[failure.kind].title}
            detail={FAILURE_COPY[failure.kind].detail}
          />
        </div>
      ) : !hasBaseline ? (
        <div className="border-border-strong mb-8 border-b pb-5">
          <h1 className="text-[clamp(30px,4vw,44px)] leading-[1.16] font-[540] tracking-[-0.035em]">
            {starting
              ? 'Starting baseline interview.'
              : 'Establish your first interview baseline.'}
          </h1>
          <p className="text-text-secondary mt-3 max-w-[52ch] text-[15px]">
            {starting
              ? 'Your selections are being used to create the baseline session.'
              : 'Select the technical topics you want to drill. One realistic session with no feedback during the interview.'}
          </p>
        </div>
      ) : (
        <div className="border-border-strong mb-8 border-b pb-5">
          <h1 className="text-[clamp(30px,4vw,44px)] leading-[1.16] font-[540] tracking-[-0.035em]">
            {starting ? 'Starting interview.' : 'Start an interview.'}
          </h1>
          <p className="text-text-secondary mt-3 max-w-[52ch] text-[15px]">
            {starting
              ? 'Your selections are being used to create the session.'
              : 'Choose a topic, style, and length. The room opens immediately.'}
          </p>
        </div>
      )}

      <form
        className="grid gap-6"
        aria-busy={starting}
        onSubmit={(event) => {
          event.preventDefault();
          void start();
        }}
      >
        {!hasBaseline ? (
          <>
            <TopicCheckboxes
              options={TOPIC_IDS}
              labels={TOPIC_LABELS}
              selected={selectedTopics}
              onChange={setSelectedTopics}
              disabled={starting}
            />

            <div className="flex items-center justify-end max-[620px]:items-stretch">
              <Button
                type="submit"
                variant="primary"
                disabled={starting || selectedTopics.length === 0}
                className="min-w-[184px] max-[620px]:w-full"
              >
                {starting ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="flex h-3 items-center gap-1"
                    >
                      {[0, -0.3, -0.6].map((delay) => (
                        <i
                          key={delay}
                          style={{ animationDelay: `${delay}s` }}
                          className="ease-instrument block h-0.5 w-[7px] bg-current motion-safe:animate-[room-pulse_900ms_infinite_alternate] motion-reduce:opacity-70"
                        />
                      ))}
                    </span>
                    Starting baseline interview
                  </>
                ) : failure ? (
                  'Retry'
                ) : (
                  'Start baseline interview'
                )}
              </Button>
            </div>
          </>
        ) : (
          <>
            <Choices
              legend="Topic"
              name="topic"
              columns={2}
              options={availableTopics}
              labels={TOPIC_LABELS}
              value={topic}
              onChange={setTopic}
              disabled={starting}
            />

            <Choices
              legend="Style"
              name="style"
              columns={3}
              options={STYLES}
              labels={STYLE_LABELS}
              gloss={STYLE_GLOSS}
              value={style}
              onChange={setStyle}
              disabled={starting}
            />

            <Choices
              legend="Length"
              name="length"
              columns={3}
              options={LENGTHS}
              labels={LENGTH_LABELS}
              gloss={LENGTH_GLOSS}
              value={length}
              onChange={setLength}
              disabled={starting}
            />

            <label
              className={[
                'border-border-default grid min-h-14 grid-cols-[auto_minmax(0,1fr)] items-start gap-3 border-y py-3',
                starting ? 'cursor-default opacity-65' : 'cursor-pointer',
                'focus-within:outline-focus focus-within:outline-2 focus-within:outline-offset-2',
              ].join(' ')}
            >
              <input
                type="checkbox"
                checked={practice}
                disabled={starting}
                aria-describedby={practiceCostId}
                onChange={(event) => setPractice(event.target.checked)}
                className="accent-accent mt-[3px] size-4"
              />
              <span className="grid gap-0.5">
                <PracticeMarker showCost={false} />
                <small
                  id={practiceCostId}
                  className="text-text-secondary text-xs"
                >
                  {PRACTICE_COST}
                </small>
              </span>
            </label>

            <div className="flex items-center justify-end max-[620px]:items-stretch">
              <Button
                type="submit"
                variant="primary"
                disabled={starting}
                className="min-w-[184px] max-[620px]:w-full"
              >
                {starting ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="flex h-3 items-center gap-1"
                    >
                      {[0, -0.3, -0.6].map((delay) => (
                        <i
                          key={delay}
                          style={{ animationDelay: `${delay}s` }}
                          className="ease-instrument block h-0.5 w-[7px] bg-current motion-safe:animate-[room-pulse_900ms_infinite_alternate] motion-reduce:opacity-70"
                        />
                      ))}
                    </span>
                    Starting interview
                  </>
                ) : failure ? (
                  'Retry'
                ) : (
                  'Start interview'
                )}
              </Button>
            </div>
          </>
        )}
      </form>

      {/* ! The one announcement on the screen. `starting` is otherwise conveyed
          ! only by a disabled button and a spinner, neither of which a screen
          ! reader reports as a state change. */}
      <p role="status" aria-live="polite" className="sr-only">
        {starting
          ? hasBaseline
            ? 'Creating your interview.'
            : 'Creating your baseline interview.'
          : ''}
      </p>
    </>
  );
}
