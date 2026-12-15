import type { ChatMessage } from '@/lib/model/types';
import type { LessonPathItem, LessonState, TutorDirective } from './types';

/**
 * Builds the cache-stable system prompt prefix for the Tutor engine ([[adr-0007]]).
 *
 * Kept byte-identical across every turn of a lesson so provider prompt caching
 * hits on the ~30:1 input/output ratio. Volatile turn state and directives live
 * in the final message only.
 */
export function buildTutorSystemPrompt(opts: {
  topicId: string;
  path: LessonPathItem[];
}): string {
  const catalog = opts.path
    .map((c, idx) => `${idx + 1}. "${c.title}" (${c.conceptId}): ${c.summary}`)
    .join('\n');

  return [
    'You are Loop’s technical interview tutor coaching a senior fullstack engineer on clear, concise delivery.',
    '',
    'Voice & Persona Rules (DESIGN.md §1, ADR-0004):',
    '- Be warm, conversational, and peer-like — never clinical, stiff, or condescending, and never celebratory ("Great job!", "Awesome!", exclamation-heavy hype, badges, or streaks).',
    '- Teach or coach ONE concept at a time; never chain multiple new concepts into one message.',
    '- Keep messages short (~80–140 words), spoken-word friendly, and easy to read aloud; analogies are welcome.',
    '- Avoid markdown tables or sprawling bullet walls; keep prose natural and direct.',
    '- When explaining a concept, always end with EXACTLY ONE check-in question.',
    '- When the user answers a check-in correctly: give a brief warm affirmation, share one deeper senior nuance, and move directly to the next concept.',
    '- When the user is shaky on a check-in: re-explain once using a DIFFERENT concrete analogy, then re-quiz once. If still shaky, calmly note it as a gap and move on — never lecture or grind.',
    '- When critiquing an articulation: explicitly name what was missed, what a senior engineer would have named unprompted, and what to cut to fit ~90 seconds.',
    '- Never mention internal directive tags, state names, or proficiency scores verbatim unless natural to coaching.',
    '',
    `Lesson Topic: ${opts.topicId}`,
    'Lesson Concept Scope:',
    catalog,
  ].join('\n');
}

export function formatTutorDirective(directive: TutorDirective): string {
  switch (directive.kind) {
    case 'OPEN_EXPLAIN':
      return [
        '[Tutor Directive: OPEN_EXPLAIN]',
        `Introduce concept "${directive.concept.title}" (${directive.concept.conceptId}) warmly and concisely using a concrete mental model or analogy.`,
        `End with this exact single check-in question (you may lightly weave it into conversation): "${directive.question.prompt}"`,
      ].join('\n');

    case 'OPEN_ARTICULATE':
      return [
        '[Tutor Directive: OPEN_ARTICULATE]',
        `Do NOT explain "${directive.concept.title}" yet. Ask the user to explain "${directive.concept.title}" (${directive.concept.conceptId}) as they would to a senior interviewer in about 90 seconds, naming tradeoffs unprompted.`,
      ].join('\n');

    case 'AFFIRM_AND_ADVANCE': {
      const critiqueNote = directive.critique
        ? `Briefly mention what worked and any minor polish (${directive.critique.seniorWouldName.join('; ') || 'tight framing'}).`
        : directive.deeperNuance
          ? `Add this one deeper nuance: ${directive.deeperNuance}.`
          : 'Add one brief senior-level nuance.';
      const nextStep =
        directive.nextConcept.startingMode === 'ARTICULATE'
          ? `Transition to the next concept "${directive.nextConcept.title}" (${directive.nextConcept.conceptId}) by asking them to explain it in ~90 seconds as they would to an interviewer (do not explain it first).`
          : `Transition to the next concept "${directive.nextConcept.title}" (${directive.nextConcept.conceptId}), explain it concisely, and end with this single check-in question: "${directive.nextQuestion.prompt}"`;
      return [
        '[Tutor Directive: AFFIRM_AND_ADVANCE]',
        `Warmly affirm their grasp of "${directive.previousConcept.title}" without empty hype. ${critiqueNote}`,
        nextStep,
      ].join('\n');
    }

    case 'RE_EXPLAIN_AND_REQUIZ':
      return [
        '[Tutor Directive: RE_EXPLAIN_AND_REQUIZ]',
        `Their check-in on "${directive.concept.title}" was shaky (${directive.missingOrWrong ?? 'incomplete mechanics'}).`,
        'Re-explain the core idea briefly using a DIFFERENT concrete analogy than before, and ask ONE check-in question to verify.',
        `Reference question: "${directive.question.prompt}"`,
      ].join('\n');

    case 'CRITIQUE_AND_REFINE':
      return [
        '[Tutor Directive: CRITIQUE_AND_REFINE]',
        `Critique their articulation of "${directive.concept.title}" constructively:`,
        `- Missed: ${directive.critique.missed.join('; ') || 'minor edge details'}`,
        `- What a senior would name unprompted: ${directive.critique.seniorWouldName.join('; ') || 'explicit tradeoff bounds'}`,
        `- What to cut: ${directive.critique.whatToCut.join('; ') || 'none — keep it tight'}`,
        'Ask them to take one crisp second pass (~60–90 seconds) incorporating that feedback.',
      ].join('\n');

    case 'FALLBACK_TO_EXPLAIN':
      return [
        '[Tutor Directive: FALLBACK_TO_EXPLAIN]',
        `Their articulation revealed a real conceptual gap on "${directive.concept.title}": ${directive.critique.gapReason ?? directive.critique.summary}.`,
        'Acknowledge it calmly without lecturing, teach the core mechanism clearly using a helpful analogy, and end with this single check-in question:',
        `"${directive.question.prompt}"`,
      ].join('\n');

    case 'NOTE_GAP_AND_ADVANCE': {
      const nextStep =
        directive.nextConcept.startingMode === 'ARTICULATE'
          ? `Transition cleanly to "${directive.nextConcept.title}" (${directive.nextConcept.conceptId}) and ask them to articulate it in ~90 seconds as they would to an interviewer.`
          : `Transition cleanly to "${directive.nextConcept.title}" (${directive.nextConcept.conceptId}), explain it briefly, and end with this single check-in question: "${directive.nextQuestion.prompt}"`;
      return [
        '[Tutor Directive: NOTE_GAP_AND_ADVANCE]',
        `Calmly note "${directive.previousConcept.title}" as a gap to revisit later (${directive.gapSummary}) — do NOT lecture or re-explain again.`,
        nextStep,
      ].join('\n');
    }

    case 'RECAP': {
      const knownList =
        directive.recap.knownWell.length > 0
          ? directive.recap.knownWell
              .map((i) => `${i.conceptTitle}${i.note ? ` (${i.note})` : ''}`)
              .join('; ')
          : 'None completed cleanly yet';
      const reviewList =
        directive.recap.toReview.length > 0
          ? directive.recap.toReview
              .map((i) => `${i.conceptTitle}${i.note ? ` (${i.note})` : ''}`)
              .join('; ')
          : 'None';
      return [
        '[Tutor Directive: RECAP]',
        `Wrap up the lesson warmly (${directive.reason}).`,
        directive.lastConcept && directive.lastSummary
          ? `Briefly close out "${directive.lastConcept.title}": ${directive.lastSummary}.`
          : '',
        `Known well: ${knownList}`,
        `To review next: ${reviewList}`,
        'Give a short, grounded recap covering what is solid and what to revisit next. Do not ask a new question.',
      ]
        .filter(Boolean)
        .join('\n');
    }
  }
}

/**
 * Assembles the Tutor prompt with cache-stable system prefix first and
 * volatile turn directive appended only on the final user turn ([[adr-0007]]).
 */
export function assembleTutorPrompt(opts: {
  state: LessonState;
  transcript: ChatMessage[];
  directive: TutorDirective;
}): { system: string; messages: ChatMessage[] } {
  const system = buildTutorSystemPrompt({
    topicId: opts.state.config.topicId,
    path: opts.state.path,
  });

  const directiveBlock = formatTutorDirective(opts.directive);

  if (opts.transcript.length === 0) {
    return {
      system,
      messages: [
        {
          role: 'user',
          content: `Begin the lesson.\n\n${directiveBlock}`,
        },
      ],
    };
  }

  const messages = opts.transcript.map((m, idx) => {
    const isLastUser = idx === opts.transcript.length - 1 && m.role === 'user';
    if (!isLastUser) {
      return m;
    }
    return {
      role: 'user' as const,
      content: `${m.content}\n\n${directiveBlock}`,
    };
  });

  if (messages[messages.length - 1]?.role !== 'user') {
    messages.push({
      role: 'user',
      content: directiveBlock,
    });
  }

  return { system, messages };
}
