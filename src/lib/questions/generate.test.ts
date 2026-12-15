import { describe, expect, it, vi } from 'vitest';
import {
  assembleQuestionGenerationPrompt,
  generateQuestionsForConcept,
} from './generate';
import type { ConceptContext } from './types';

const sampleConcept: ConceptContext = {
  id: 'cache-invalidation',
  title: 'Cache Invalidation',
  summary:
    'Tradeoffs between write-through, write-behind, and event-driven invalidation. Race conditions and cache stampedes under high load.',
  topicId: 'system-design',
};

describe('Question Generator (Tier-1)', () => {
  describe('assembleQuestionGenerationPrompt', () => {
    it('includes cache-stable instructions, concept details, and default counts', () => {
      const { system, userMessage } =
        assembleQuestionGenerationPrompt(sampleConcept);

      expect(system).toContain('Concept ID: cache-invalidation');
      expect(system).toContain('Concept Title: Cache Invalidation');
      expect(system).toContain('Topic: system-design');
      expect(system).toContain('Substantive Summary:');
      expect(system).toContain(sampleConcept.summary);
      expect(system).toContain('exactly 2 INTERVIEW question(s) and 2 QUIZ');
      expect(userMessage).toContain('cache-invalidation');
    });

    it('respects custom interviewCount and quizCount', () => {
      const { system, userMessage } = assembleQuestionGenerationPrompt(
        sampleConcept,
        {
          interviewCount: 3,
          quizCount: 1,
        },
      );

      expect(system).toContain('exactly 3 INTERVIEW question(s) and 1 QUIZ');
      expect(userMessage).toContain('3 INTERVIEW questions and 1 QUIZ');
    });

    it('supports quiz-only and interview-only single-kind prompts', () => {
      const quizOnly = assembleQuestionGenerationPrompt(sampleConcept, {
        interviewCount: 0,
        quizCount: 1,
      });
      expect(quizOnly.system).toContain('exactly 1 QUIZ question(s)');
      expect(quizOnly.system).not.toContain('INTERVIEW questions must');
      expect(quizOnly.userMessage).toContain('1 QUIZ question ');

      const interviewOnly = assembleQuestionGenerationPrompt(sampleConcept, {
        interviewCount: 1,
        quizCount: 0,
      });
      expect(interviewOnly.system).toContain('exactly 1 INTERVIEW question(s)');
      expect(interviewOnly.system).not.toContain('QUIZ questions must');
      expect(interviewOnly.userMessage).toContain('1 INTERVIEW question ');
    });
  });

  describe('generateQuestionsForConcept', () => {
    it('parses valid model output and returns validated questions', async () => {
      const mockGenerate = vi.fn().mockResolvedValue({
        text: JSON.stringify({
          questions: [
            {
              kind: 'INTERVIEW',
              prompt:
                'We have stale reads after user updates. How would you design distributed cache invalidation?',
              modelAnswer:
                'Discuss write-through vs write-behind, Redis pub/sub invalidation, and TTL fallbacks.',
              difficulty: 3,
            },
            {
              kind: 'QUIZ',
              prompt:
                'What is the primary risk of write-behind caching during sudden node failure?',
              modelAnswer:
                'Data loss for writes buffered in cache but not yet committed to the database.',
              difficulty: 2,
            },
          ],
        }),
        usage: { tokensIn: 200, tokensOut: 150 },
      });

      const mockModel = {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        generate: mockGenerate,
        stream: vi.fn(),
      };

      const questions = await generateQuestionsForConcept(sampleConcept, {
        modelOverride: mockModel,
      });

      expect(questions).toHaveLength(2);
      expect(questions[0].kind).toBe('INTERVIEW');
      expect(questions[0].prompt).toContain('stale reads');
      expect(questions[1].kind).toBe('QUIZ');
      expect(mockGenerate).toHaveBeenCalledTimes(1);
    });

    it('throws when model returns unparseable JSON', async () => {
      const mockModel = {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        generate: vi.fn().mockResolvedValue({
          text: 'Not JSON at all',
          usage: null,
        }),
        stream: vi.fn(),
      };

      await expect(
        generateQuestionsForConcept(sampleConcept, {
          modelOverride: mockModel,
        }),
      ).rejects.toThrow(/Failed to parse model response as JSON/);
    });

    it('throws when model returns JSON violating the question schema', async () => {
      const mockModel = {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        generate: vi.fn().mockResolvedValue({
          text: JSON.stringify({
            questions: [
              {
                kind: 'INVALID_KIND',
                prompt: 'Short',
                modelAnswer: 'Short',
              },
            ],
          }),
          usage: null,
        }),
        stream: vi.fn(),
      };

      await expect(
        generateQuestionsForConcept(sampleConcept, {
          modelOverride: mockModel,
        }),
      ).rejects.toThrow(/failed question schema validation/);
    });
  });
});
