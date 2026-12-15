'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Banner } from '@/components/ui/banner';
import { Button, Shortcut } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/field';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { topicLabel } from '@/lib/session/labels';
import type {
  GradedTurnPayload,
  LessonActivePrompt,
  LessonCompletionReason,
  LessonPathSummary,
  LessonRecap,
  TutorConceptMode,
  TutorPhase,
} from '@/lib/tutor';
import type { LessonFailure } from './sse';
import type { LessonMessageItem, LessonTurnStatus } from './use-lesson';

export function LessonHeader({
  topicId,
  canEnd,
  onEndClick,
}: {
  topicId: string;
  canEnd: boolean;
  onEndClick: () => void;
}) {
  return (
    <header className="border-border-subtle bg-background-base/95 sticky top-0 z-20 grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 border-b px-5 backdrop-blur-md sm:px-8">
      <Link
        href="/"
        className="text-text-primary font-[680] tracking-[-0.025em] no-underline"
      >
        Loop
      </Link>
      <span className="text-text-tertiary truncate text-center font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
        Lesson · {topicLabel(topicId)}
      </span>
      <div className="flex items-center gap-2">
        {canEnd ? (
          <Button
            variant="ghost"
            size="compact"
            onClick={onEndClick}
            className="min-h-9"
          >
            End lesson
          </Button>
        ) : null}
        <ThemeToggle />
      </div>
    </header>
  );
}

export function ConceptRail({
  path,
  conceptIndex,
  currentMode,
  isCompleted,
}: {
  path: LessonPathSummary[];
  conceptIndex: number;
  currentMode: TutorConceptMode;
  isCompleted: boolean;
}) {
  if (path.length === 0) return null;

  if (path.length === 1) {
    const single = path[0];
    const modeLabel =
      currentMode === 'ARTICULATE' ? 'Articulate first' : 'Explain & check-in';
    return (
      <div className="border-border-subtle bg-background-sunken/50 border-b px-5 py-2.5 sm:px-8">
        <div className="mx-auto flex max-w-[740px] flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="text-text-tertiary font-mono text-[10px] font-semibold tracking-wider uppercase">
              Concept drill
            </span>
            <span aria-hidden="true" className="text-border-strong">
              ·
            </span>
            <span className="text-text-primary font-medium">
              {single.title}
            </span>
          </div>
          <span className="text-text-secondary font-mono text-[11px]">
            {isCompleted ? 'Completed' : modeLabel}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="border-border-subtle bg-background-sunken/50 border-b px-5 py-2.5 sm:px-8">
      <div className="mx-auto flex max-w-[740px] flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        <span className="text-text-tertiary font-mono text-[10px] font-semibold tracking-wider uppercase">
          Path
        </span>
        <ol className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0">
          {path.map((item, idx) => {
            const isActive = !isCompleted && idx === conceptIndex;
            const isDone = isCompleted || idx < conceptIndex;
            return (
              <li
                key={item.conceptId}
                aria-current={isActive ? 'step' : undefined}
                className={[
                  'flex items-center gap-1.5',
                  isActive
                    ? 'text-text-primary font-semibold'
                    : isDone
                      ? 'text-text-secondary'
                      : 'text-text-tertiary',
                ].join(' ')}
              >
                <span className="font-mono text-[10px] tabular-nums">
                  {idx + 1}.
                </span>
                <span>{item.title}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

function articulationHeading(verdict: 'STRONG' | 'SHAKY' | 'GAP'): string {
  switch (verdict) {
    case 'STRONG':
      return 'Articulation · Solid';
    case 'SHAKY':
      return 'Articulation · Needs tightening';
    case 'GAP':
      return 'Articulation · Gap found — switching to explanation';
  }
}

function quizHeading(verdict: 'CORRECT' | 'SHAKY' | 'INCORRECT'): string {
  switch (verdict) {
    case 'CORRECT':
      return 'Check-in · On target';
    case 'SHAKY':
      return 'Check-in · Shaky — trying another angle';
    case 'INCORRECT':
      return 'Check-in · Missed';
  }
}

export function InlineGradeReadout({ grade }: { grade: GradedTurnPayload }) {
  if (grade.kind === 'articulation') {
    const { verdict, missed, seniorWouldName, whatToCut, gapReason } =
      grade.result;
    const hasDetails =
      missed.length > 0 ||
      seniorWouldName.length > 0 ||
      whatToCut.length > 0 ||
      Boolean(gapReason);

    return (
      <div
        aria-label="Articulation evaluation"
        className="border-border-default bg-background-raised/70 mt-2.5 rounded-[var(--radius)] border px-3.5 py-2.5 text-xs"
      >
        <div className="text-text-primary font-mono text-[10px] font-semibold tracking-wider uppercase">
          {articulationHeading(verdict)}
        </div>
        {hasDetails ? (
          <dl className="text-text-secondary mt-2 grid gap-1.5">
            {missed.length > 0 ? (
              <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                <dt className="text-text-tertiary font-mono text-[10px] uppercase">
                  Missed:
                </dt>
                <dd className="m-0">{missed.join(' · ')}</dd>
              </div>
            ) : null}
            {seniorWouldName.length > 0 ? (
              <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                <dt className="text-text-tertiary font-mono text-[10px] uppercase">
                  Senior would name:
                </dt>
                <dd className="m-0">{seniorWouldName.join(' · ')}</dd>
              </div>
            ) : null}
            {whatToCut.length > 0 ? (
              <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                <dt className="text-text-tertiary font-mono text-[10px] uppercase">
                  Cut:
                </dt>
                <dd className="m-0">{whatToCut.join(' · ')}</dd>
              </div>
            ) : null}
            {gapReason ? (
              <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                <dt className="text-text-tertiary font-mono text-[10px] uppercase">
                  Gap:
                </dt>
                <dd className="m-0">{gapReason}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </div>
    );
  }

  const { verdict, missingOrWrong } = grade.result;
  return (
    <div
      aria-label="Check-in evaluation"
      className="border-border-default bg-background-raised/70 mt-2.5 rounded-[var(--radius)] border px-3.5 py-2.5 text-xs"
    >
      <div className="text-text-primary font-mono text-[10px] font-semibold tracking-wider uppercase">
        {quizHeading(verdict)}
      </div>
      {missingOrWrong ? (
        <p className="text-text-secondary m-0 mt-1.5">{missingOrWrong}</p>
      ) : null}
    </div>
  );
}

function renderInlineFormatting(text: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`)/g;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let key = 0;

  for (const match of text.matchAll(tokenPattern)) {
    const full = match[0];
    const index = match.index ?? 0;

    if (index > cursor) {
      nodes.push(text.slice(cursor, index));
    }

    if (full.startsWith('**') && full.endsWith('**')) {
      nodes.push(
        <strong key={`b-${key++}`} className="text-text-primary font-semibold">
          {full.slice(2, -2)}
        </strong>,
      );
    } else if (full.startsWith('`') && full.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${key++}`}
          className="border-border-subtle bg-background-sunken/80 rounded border px-1 py-0.5 font-mono text-[0.88em]"
        >
          {full.slice(1, -1)}
        </code>,
      );
    }

    cursor = index + full.length;
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes.length > 0 ? nodes : [text];
}

function TutorBubble({
  content,
  conceptTitle,
  isStreaming = false,
}: {
  content: string;
  conceptTitle?: string;
  isStreaming?: boolean;
}) {
  return (
    // ! Warmth lives inside tutor dialogue (DESIGN.md §1): softer tinted raised
    // ! surface and comfortable 64ch editorial measure, using --graphite-* vars
    // ! so light/dark [data-theme] toggling stays consistent.
    <article
      className="border-accent/65 bg-[color-mix(in_srgb,var(--graphite-bg-raised)_86%,var(--graphite-accent-subtle))] rounded-[var(--panel-radius)] border-l-2 px-5 py-4"
      aria-busy={isStreaming ? 'true' : undefined}
    >
      <header className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-text-secondary text-[12px] font-semibold">
          Tutor
        </span>
        {conceptTitle ? (
          <span className="text-text-tertiary font-mono text-[10px] tracking-wider uppercase">
            {conceptTitle}
          </span>
        ) : null}
      </header>
      <p className="text-text-primary m-0 max-w-[64ch] text-[15.5px] leading-[1.7] whitespace-pre-wrap">
        {renderInlineFormatting(content)}
      </p>
    </article>
  );
}

function UserBubble({
  content,
  grade,
}: {
  content: string;
  grade?: GradedTurnPayload;
}) {
  return (
    <article className="border-border-subtle bg-background-sunken/70 rounded-[var(--panel-radius)] border px-4 py-3.5">
      <header className="mb-1.5">
        <span className="text-text-tertiary text-[12px] font-semibold">
          You
        </span>
      </header>
      <p className="text-text-primary m-0 max-w-[64ch] text-[15px] leading-[1.65] whitespace-pre-wrap">
        {content}
      </p>
      {grade ? <InlineGradeReadout grade={grade} /> : null}
    </article>
  );
}

function TutorActivityIndicator({ label }: { label: string }) {
  return (
    <div className="border-border-subtle bg-background-raised/60 flex items-center gap-3 rounded-[var(--panel-radius)] border px-5 py-4 text-[13px] text-text-secondary">
      <span aria-hidden="true" className="flex w-16 items-center gap-[4px]">
        {[0, -0.25, -0.5, -0.25, 0].map((delay, index) => (
          <i
            key={index}
            className="bg-accent ease-instrument block h-0.5 w-2.5 motion-safe:animate-[room-pulse_1.4s_infinite_alternate] motion-reduce:opacity-70"
            style={{ animationDelay: `${delay}s` }}
          />
        ))}
      </span>
      <span>{label}</span>
    </div>
  );
}

export function ConversationThread({
  messages,
  path,
  pendingUserContent,
  pendingGrade,
  streamingContent,
  turnStatus,
}: {
  messages: LessonMessageItem[];
  path: LessonPathSummary[];
  pendingUserContent: string | null;
  pendingGrade: GradedTurnPayload | null;
  streamingContent: string;
  turnStatus: LessonTurnStatus;
}) {
  const titleByConcept = new Map(path.map((p) => [p.conceptId, p.title]));
  const renderedMessages = [];
  let lastShownConceptId: string | null = null;

  for (const msg of messages) {
    if (msg.role === 'TUTOR') {
      const showConceptTag =
        msg.conceptId !== null && msg.conceptId !== lastShownConceptId;
      if (msg.conceptId) {
        lastShownConceptId = msg.conceptId;
      }
      const conceptTitle = showConceptTag
        ? titleByConcept.get(msg.conceptId!)
        : undefined;
      renderedMessages.push(
        <TutorBubble
          key={msg.id}
          content={msg.content}
          conceptTitle={conceptTitle}
        />,
      );
    } else {
      renderedMessages.push(
        <UserBubble key={msg.id} content={msg.content} grade={msg.grade} />,
      );
    }
  }

  return (
    <div className="space-y-5" aria-label="Lesson conversation">
      {renderedMessages}

      {pendingUserContent !== null ? (
        <>
          <UserBubble
            content={pendingUserContent}
            grade={pendingGrade ?? undefined}
          />
          {turnStatus === 'grading' || streamingContent.length === 0 ? (
            <TutorActivityIndicator
              label={
                turnStatus === 'grading'
                  ? 'Reading your answer…'
                  : 'Tutor is responding…'
              }
            />
          ) : (
            <TutorBubble content={streamingContent} isStreaming />
          )}
        </>
      ) : null}
    </div>
  );
}

function promptEyebrow(phase: Exclude<TutorPhase, 'RECAP'>): string {
  switch (phase) {
    case 'ARTICULATING':
      return 'Articulation prompt · ~90s';
    case 'REFINING':
      return 'Refinement pass · ~60–90s';
    case 'EXPLAINING':
      return 'Check-in question';
    case 'RE_EXPLAINING':
      return 'Second check-in';
  }
}

export function ActivePromptCard({ prompt }: { prompt: LessonActivePrompt }) {
  return (
    <section
      aria-label="Current prompt"
      className="border-border-default bg-background-raised rounded-[var(--panel-radius)] border px-4 py-3.5"
    >
      <span className="text-text-tertiary mb-1 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
        {promptEyebrow(prompt.phase)}
      </span>
      <p className="text-text-primary m-0 max-w-[64ch] text-[14px] leading-[1.55] font-medium">
        {prompt.text}
      </p>
    </section>
  );
}

const FAILURE_COPY: Record<
  LessonFailure['kind'],
  { title: string; detail: string }
> = {
  'provider-unavailable': {
    title: 'Tutor could not respond.',
    detail: 'Your answer is preserved below. Retry when you are ready.',
  },
  'quota-exhausted': {
    title: 'Tutor cannot respond yet.',
    detail:
      'Usage limit reached. Your answer is preserved below — retry once the limit resets.',
  },
  'unusable-response': {
    title: 'Tutor produced an unusable response.',
    detail: 'Your answer is preserved below. Retry when you are ready.',
  },
};

export function LessonFailureBanner({
  failure,
  onRetry,
  onEnd,
}: {
  failure: LessonFailure;
  onRetry: () => void;
  onEnd: () => void;
}) {
  const copy = FAILURE_COPY[failure.kind];
  return (
    <Banner
      variant="danger"
      title={copy.title}
      detail={copy.detail}
      actions={
        <>
          <Button
            variant="primary"
            size="compact"
            disabled={!failure.retryable}
            onClick={onRetry}
          >
            Retry
          </Button>
          <Button variant="ghost" size="compact" onClick={onEnd}>
            End lesson
          </Button>
        </>
      }
    />
  );
}

export function LessonComposer({
  draft,
  phase,
  disabled,
  locked,
  onDraftChange,
  onSubmit,
}: {
  draft: string;
  phase: TutorPhase;
  disabled: boolean;
  locked: boolean;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const isArticulation = phase === 'ARTICULATING' || phase === 'REFINING';
  const label = isArticulation ? 'Your explanation' : 'Your answer';
  const placeholder = isArticulation
    ? 'Explain the concept and name the tradeoffs unprompted…'
    : 'Answer the check-in question concisely…';

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && !locked && draft.trim().length > 0) {
          onSubmit();
        }
      }}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
          event.preventDefault();
          if (!disabled && !locked && draft.trim().length > 0) {
            onSubmit();
          }
        }
      }}
    >
      <Field label={label}>
        {({ id }) => (
          <Textarea
            id={id}
            name="lesson-answer"
            value={draft}
            disabled={disabled || locked}
            placeholder={placeholder}
            onChange={(event) => onDraftChange(event.target.value)}
            className={isArticulation ? 'min-h-[9rem]' : 'min-h-[6.5rem]'}
          />
        )}
      </Field>
      <div className="flex items-center justify-end">
        <Button
          type="submit"
          variant="primary"
          disabled={disabled || locked || draft.trim().length === 0}
        >
          Send <Shortcut>⌘ ↵</Shortcut>
        </Button>
      </div>
    </form>
  );
}

function completionReasonLabel(reason: LessonCompletionReason | null): string {
  switch (reason) {
    case 'CONCEPTS_COMPLETED':
      return 'All concepts covered';
    case 'TURN_CAP_REACHED':
      return 'Turn limit reached';
    case 'MANUAL_END':
      return 'Ended early';
    default:
      return 'Lesson finished';
  }
}

export function LessonRecapPanel({
  topicId,
  recap,
  completionReason,
}: {
  topicId: string;
  recap: LessonRecap;
  completionReason: LessonCompletionReason | null;
}) {
  return (
    <section
      aria-labelledby="lesson-recap-heading"
      className="border-border-default bg-background-raised rounded-[var(--panel-radius)] border p-6"
    >
      <header className="border-border-subtle mb-5 flex flex-wrap items-baseline justify-between gap-3 border-b pb-4">
        <div>
          <span className="text-text-tertiary mb-1 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
            Lesson recap
          </span>
          <h2
            id="lesson-recap-heading"
            className="text-text-primary text-lg font-semibold tracking-[-0.02em]"
          >
            What is solid and what to revisit
          </h2>
        </div>
        <span className="text-text-tertiary font-mono text-[11px]">
          {completionReasonLabel(completionReason)}
        </span>
      </header>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section aria-labelledby="recap-known-well">
          <h3
            id="recap-known-well"
            className="text-text-tertiary mb-3 font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase"
          >
            Known well ({recap.knownWell.length})
          </h3>
          {recap.knownWell.length === 0 ? (
            <p className="text-text-secondary m-0 text-sm">
              No concepts were marked solid in this session.
            </p>
          ) : (
            <ul className="border-border-subtle m-0 list-none divide-y divide-border-subtle border-y p-0">
              {recap.knownWell.map((item) => (
                <li key={item.conceptId} className="py-3">
                  <strong className="text-text-primary block text-[13px] font-semibold">
                    {item.conceptTitle}
                  </strong>
                  {item.note ? (
                    <p className="text-text-secondary m-0 mt-1 text-xs leading-relaxed">
                      {item.note}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="recap-to-review">
          <h3
            id="recap-to-review"
            className="text-text-tertiary mb-3 font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase"
          >
            To review next ({recap.toReview.length})
          </h3>
          {recap.toReview.length === 0 ? (
            <p className="text-text-secondary m-0 text-sm">
              Nothing queued for follow-up from this lesson.
            </p>
          ) : (
            <ul className="border-border-subtle m-0 list-none divide-y divide-border-subtle border-y p-0">
              {recap.toReview.map((item) => (
                <li
                  key={item.conceptId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <strong className="text-text-primary block text-[13px] font-semibold">
                      {item.conceptTitle}
                    </strong>
                    {item.note ? (
                      <p className="text-text-secondary m-0 mt-1 text-xs leading-relaxed">
                        {item.note}
                      </p>
                    ) : null}
                  </div>
                  <Link
                    href={`/lesson?concept=${encodeURIComponent(
                      item.conceptId,
                    )}&topic=${encodeURIComponent(topicId)}`}
                    className="border-border-default bg-background-base text-text-primary hover:bg-background-overlay inline-flex min-h-8 items-center rounded border px-2.5 py-1 text-xs font-semibold whitespace-nowrap no-underline transition-colors"
                  >
                    Drill again →
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <footer className="border-border-subtle mt-6 flex flex-wrap items-center gap-3 border-t pt-5">
        <Link
          href={`/start-interview?topic=${encodeURIComponent(topicId)}`}
          className="bg-accent text-background-sunken hover:bg-accent-hover inline-flex min-h-10 items-center justify-center rounded-[var(--radius)] px-4 py-2 text-[13px] font-semibold no-underline transition-colors"
        >
          Start an interview
        </Link>
        <Link
          href="/"
          className="border-border-default bg-background-base text-text-primary hover:bg-background-overlay inline-flex min-h-10 items-center justify-center rounded-[var(--radius)] border px-4 py-2 text-[13px] font-semibold no-underline transition-colors"
        >
          Return to dashboard
        </Link>
        <Link
          href="/proficiency"
          className="text-text-secondary hover:text-text-primary ml-auto inline-flex min-h-10 items-center text-[13px] font-semibold no-underline transition-colors"
        >
          Proficiency map →
        </Link>
      </footer>
    </section>
  );
}

export function TerminalLessonBanner({
  status,
  topicId,
  conceptId,
}: {
  status: string;
  topicId: string;
  conceptId: string;
}) {
  const retryHref = `/lesson?concept=${encodeURIComponent(conceptId)}&topic=${encodeURIComponent(topicId)}`;
  const isFailed = status === 'FAILED';

  return (
    <Banner
      variant={isFailed ? 'danger' : 'info'}
      title={
        isFailed
          ? 'This lesson ended unexpectedly.'
          : 'This lesson was closed after inactivity.'
      }
      detail={
        isFailed
          ? 'Your completed turns remain recorded above. Start a fresh drill to continue.'
          : 'Abandoned lessons cannot be resumed. Start a fresh drill when you are ready.'
      }
      actions={
        <>
          <Link
            href={retryHref}
            className="bg-accent text-background-sunken hover:bg-accent-hover inline-flex min-h-9 items-center justify-center rounded-[var(--radius)] px-3 py-1.5 text-xs font-semibold no-underline transition-colors"
          >
            Start fresh drill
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
  );
}

export function EndLessonDialog({
  open,
  pending,
  failed,
  onDismiss,
  onConfirm,
}: {
  open: boolean;
  pending: boolean;
  failed: boolean;
  onDismiss: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onDismiss={onDismiss}
      title="End this lesson?"
      description={
        failed ? (
          <span role="alert" className="text-danger">
            This lesson could not be ended. It is still running — try again, or
            keep working.
          </span>
        ) : (
          'Your progress so far will be saved to an end-of-lesson recap.'
        )
      }
      actions={
        <>
          <Button variant="secondary" data-autofocus onClick={onDismiss}>
            Keep working
          </Button>
          <Button variant="danger" disabled={pending} onClick={onConfirm}>
            {pending ? 'Ending…' : 'End lesson'}
          </Button>
        </>
      }
    />
  );
}
