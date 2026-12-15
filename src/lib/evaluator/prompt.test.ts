import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '@/lib/model/types';
import { checkCurrentRubricAnchors } from './golden/anchors';
import {
  assembleEvaluatorPrompt,
  assembleRetryMessage,
  buildEvaluatorSystemPrompt,
  formatTranscript,
} from './prompt';
import type { EvaluatorConceptScope } from './types';

describe('Evaluator Prompt Assembly (Tier-1)', () => {
  const mockConcepts: EvaluatorConceptScope[] = [
    {
      id: 'cache-invalidation',
      title: 'Cache Invalidation & Expiration',
      summary:
        'Mechanics of TTLs, event-driven invalidation, and write-through/write-around patterns.',
    },
    {
      id: 'db-indexing',
      title: 'Database Indexing & Query Plans',
      summary:
        'B-tree vs hash indexes, compound indexes, and query execution plans.',
    },
  ];

  const sampleTranscript1: ChatMessage[] = [
    {
      role: 'assistant',
      content: 'Explain cache invalidation in distributed systems.',
    },
    {
      role: 'user',
      content: 'You can use TTLs or event-driven invalidation via Kafka.',
    },
  ];

  const sampleTranscript2: ChatMessage[] = [
    { role: 'assistant', content: 'What happens if the cache and DB diverge?' },
    {
      role: 'user',
      content:
        'Dual writes can cause split-brain, so we use CDC with Debezium.',
    },
  ];

  it('generates a bit-for-bit identical system prompt across different transcripts (cache-stable)', () => {
    const prompt1 = assembleEvaluatorPrompt({
      conceptsInScope: mockConcepts,
      transcript: sampleTranscript1,
    });

    const prompt2 = assembleEvaluatorPrompt({
      conceptsInScope: mockConcepts,
      transcript: sampleTranscript2,
    });

    // Cache-stable invariant: the system instruction is identical
    expect(prompt1.system).toBe(prompt2.system);
  });

  it('includes all dimension rubrics and overall rubric in the system prompt', () => {
    const system = buildEvaluatorSystemPrompt(mockConcepts);

    expect(system).toContain('Correctness (1-10)');
    expect(system).toContain('Depth (1-10)');
    expect(system).toContain('Tradeoffs (1-10)');
    expect(system).toContain('Communication (1-10)');
    expect(system).toContain('Overall Score (1-10)');
    expect(system).toContain('Unprompted identification of tradeoffs');
    expect(checkCurrentRubricAnchors()).toEqual({ passed: true, issues: [] });
  });

  it('embeds all in-scope concept IDs, titles, and summaries in the catalog', () => {
    const system = buildEvaluatorSystemPrompt(mockConcepts);

    expect(system).toContain('id: "cache-invalidation"');
    expect(system).toContain('title: "Cache Invalidation & Expiration"');
    expect(system).toContain('summary: "Mechanics of TTLs');
    expect(system).toContain('id: "db-indexing"');
  });

  it('formats transcript with Interviewer and Candidate labels', () => {
    const formatted = formatTranscript(sampleTranscript1);

    expect(formatted).toContain('[Interviewer]: Explain cache invalidation');
    expect(formatted).toContain('[Candidate]: You can use TTLs');
  });

  it('handles empty transcript gracefully', () => {
    const formatted = formatTranscript([]);
    expect(formatted).toBe('(Empty transcript)');
  });

  it('formats retry turn with error details', () => {
    const retryMsg = assembleRetryMessage({
      validationError:
        'Number must be less than or equal to 10 at dimensions.correctness',
    });

    expect(retryMsg.role).toBe('user');
    expect(retryMsg.content).toContain(
      'failed validation with the following error(s)',
    );
    expect(retryMsg.content).toContain(
      'Number must be less than or equal to 10',
    );
  });
});
