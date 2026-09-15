import { describe, expect, it } from 'vitest';
import type { SessionConfig } from '@/lib/session/types';
import { assembleInterviewerPrompt } from './prompt';
import { getSeedQuestion } from './questions';

describe('assembleInterviewerPrompt', () => {
  const sampleConfig: SessionConfig = {
    topic: 'system-design',
    style: 'startup',
    length: 'standard',
    difficulty: 3,
    probeBudget: 2,
    turnCap: 16,
    practice: false,
    baseline: false,
  };

  const sampleQuestion = getSeedQuestion('system-design', 'cache-invalidation');

  it('places stable persona, style guidance, and question context in system instruction', () => {
    const { system, messages } = assembleInterviewerPrompt({
      config: sampleConfig,
      question: sampleQuestion,
    });

    // Stable persona & rules
    expect(system).toContain('senior fullstack engineering interviewer');
    expect(system).toContain('Never confirm or deny correctness');
    expect(system).toContain(
      'No feedback of any kind until the post-interview report',
    );
    expect(system).toContain('output must NEVER contain solution content');
    expect(system).toContain(
      'Acknowledge and redirect: "I\'d like to hear your thinking on that."',
    );
    expect(system).toContain('Ask exactly one question at a time');
    expect(system).toContain(
      "Probe the candidate's prior answer deeper to find their edge",
    );

    // Style guidance
    expect(system).toContain('Style: Startup — pragmatic');

    // Question context & concept binding
    expect(system).toContain('Target Concept: cache-invalidation');
    expect(system).toContain(sampleQuestion.prompt);
    expect(system).toContain('Model Answer & Key Technical Criteria:');
    expect(system).toContain(sampleQuestion.modelAnswer!);

    // Volatile content starts with opening trigger
    expect(messages).toEqual([
      { role: 'user', content: 'Begin the interview.' },
    ]);
  });

  it('falls back to focal points when modelAnswer is absent', () => {
    const questionWithoutModelAnswer = {
      id: 'q-focal',
      conceptId: 'cache-invalidation',
      prompt: 'How would you architect cache invalidation?',
      focalPoints: ['Point A', 'Point B'],
    };

    const { system } = assembleInterviewerPrompt({
      config: sampleConfig,
      question: questionWithoutModelAnswer,
    });

    expect(system).toContain('Focal Points to Evaluate:');
    expect(system).toContain('Point A');
    expect(system).toContain('Point B');
    expect(system).not.toContain('Model Answer & Key Technical Criteria:');
  });

  it('maintains a bit-for-bit invariant system instruction across turns for prompt caching (ADR-0007)', () => {
    const turn1 = assembleInterviewerPrompt({
      config: sampleConfig,
      question: sampleQuestion,
      transcript: [],
    });

    const turn2 = assembleInterviewerPrompt({
      config: sampleConfig,
      question: sampleQuestion,
      transcript: [
        { role: 'user', content: 'Begin the interview.' },
        {
          role: 'assistant',
          content: 'How do you handle invalidation in multi-region caches?',
        },
        {
          role: 'user',
          content:
            'We use write-through with Redis pub-sub invalidation messages.',
        },
      ],
    });

    // The system prompt must be 100% identical to ensure cache hits
    expect(turn1.system).toBe(turn2.system);

    // Only messages change
    expect(turn2.messages).toHaveLength(3);
    expect(turn2.messages[2].content).toContain('write-through with Redis');
  });

  it('adapts style guidance according to session config', () => {
    const startup = assembleInterviewerPrompt({
      config: { ...sampleConfig, style: 'startup' },
      question: sampleQuestion,
    });
    expect(startup.system).toContain('Style: Startup — pragmatic');

    const bigTech = assembleInterviewerPrompt({
      config: { ...sampleConfig, style: 'big tech' },
      question: sampleQuestion,
    });
    expect(bigTech.system).toContain('Style: Big Tech — deep-dive');

    const tough = assembleInterviewerPrompt({
      config: { ...sampleConfig, style: 'tough' },
      question: sampleQuestion,
    });
    expect(tough.system).toContain('Style: Tough — challenge every claim');
  });

  it('includes modelAnswer as key technical criteria when present', () => {
    const questionWithModelAnswer = {
      id: 'q-custom',
      conceptId: 'cache-invalidation',
      prompt: 'How would you architect cache invalidation?',
      modelAnswer:
        'Use write-through with Redis pub/sub invalidation and short TTLs.',
    };

    const { system } = assembleInterviewerPrompt({
      config: sampleConfig,
      question: questionWithModelAnswer,
    });

    expect(system).toContain('Model Answer & Key Technical Criteria:');
    expect(system).toContain(questionWithModelAnswer.modelAnswer);
    expect(system).not.toContain('Focal Points to Evaluate:');
  });
});
