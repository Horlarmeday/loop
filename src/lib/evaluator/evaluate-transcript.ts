import { getModel } from '../model';
import { calculateCostUsd } from '../model/pricing';
import type { ChatMessage, LanguageModel } from '../model/types';
import { assembleEvaluatorPrompt, assembleRetryMessage } from './prompt';
import {
  createReportSchema,
  parseRawReportJson,
  sanitizeReport,
} from './schema';
import type {
  EvaluatorConceptScope,
  EvaluatorResult,
  SanitizeReportResult,
} from './types';

export interface EvaluateTranscriptOptions {
  transcript: ChatMessage[];
  conceptsInScope: EvaluatorConceptScope[];
  modelOverride?: LanguageModel;
  signal?: AbortSignal;
}

export class EvaluatorValidationError extends Error {
  readonly attempts: number;
  readonly tokensIn: number;
  readonly tokensOut: number;
  readonly lastError: string;
  readonly model: string;
  readonly provider: string;

  constructor(
    message: string,
    details: {
      attempts: number;
      tokensIn: number;
      tokensOut: number;
      lastError: string;
      model: string;
      provider: string;
    },
  ) {
    super(message);
    this.name = 'EvaluatorValidationError';
    this.attempts = details.attempts;
    this.tokensIn = details.tokensIn;
    this.tokensOut = details.tokensOut;
    this.lastError = details.lastError;
    this.model = details.model;
    this.provider = details.provider;
  }
}

/**
 * Runs the single Evaluator LLM pass against an in-memory transcript and concept
 * catalog with zero database dependencies.
 *
 * - Dynamically binds conceptId to in-scope concepts via `createReportSchema`.
 * - Runs at `temperature: 0` per ADR-0003.
 * - Implements a 1-retry policy with validation error feedback.
 * - Drops and logs any remaining hallucinated concept IDs on attempt 2.
 */
export async function evaluateTranscript(
  opts: EvaluateTranscriptOptions,
): Promise<EvaluatorResult> {
  if (opts.transcript.length === 0) {
    throw new Error('Cannot evaluate empty transcript');
  }
  if (opts.conceptsInScope.length === 0) {
    throw new Error('Cannot evaluate transcript without conceptsInScope');
  }

  const conceptIds = opts.conceptsInScope.map((c) => c.id);
  const model = opts.modelOverride ?? getModel('evaluator');
  const schema = createReportSchema(conceptIds);
  const { system, messages } = assembleEvaluatorPrompt({
    conceptsInScope: opts.conceptsInScope,
    transcript: opts.transcript,
  });

  let totalTokensIn = 0;
  let totalTokensOut = 0;
  let attempts = 0;
  let sanitizedResult: SanitizeReportResult;

  // Attempt 1: Strict parse
  attempts++;
  const response1 = await model.generate({
    system,
    messages,
    temperature: 0,
    signal: opts.signal,
  });
  totalTokensIn += response1.usage?.tokensIn ?? 0;
  totalTokensOut += response1.usage?.tokensOut ?? 0;

  try {
    const parsed1 = parseRawReportJson(response1.text);
    const validated1 = schema.parse(parsed1);
    sanitizedResult = sanitizeReport(validated1, conceptIds);
  } catch (err1) {
    const errorMsg1 = err1 instanceof Error ? err1.message : String(err1);

    // Attempt 2: Inject validation error into retry message
    attempts++;
    const retryMessage = assembleRetryMessage({
      previousResponse: response1.text,
      validationError: errorMsg1,
    });
    const retryMessages: ChatMessage[] = [
      ...messages,
      { role: 'assistant', content: response1.text },
      retryMessage,
    ];

    const response2 = await model.generate({
      system,
      messages: retryMessages,
      temperature: 0,
      signal: opts.signal,
    });
    totalTokensIn += response2.usage?.tokensIn ?? 0;
    totalTokensOut += response2.usage?.tokensOut ?? 0;

    try {
      const parsed2 = parseRawReportJson(response2.text);
      // On attempt 2: drop and log any remaining hallucinated concept IDs
      sanitizedResult = sanitizeReport(parsed2, conceptIds);
    } catch (err2) {
      const errorMsg2 = err2 instanceof Error ? err2.message : String(err2);
      const lastError = `Attempt 1: ${errorMsg1}; Attempt 2: ${errorMsg2}`;
      throw new EvaluatorValidationError(
        `Evaluator failed after 1 retry: ${lastError}`,
        {
          attempts,
          tokensIn: totalTokensIn,
          tokensOut: totalTokensOut,
          lastError,
          model: model.model,
          provider: model.provider,
        },
      );
    }
  }

  const costUsd = calculateCostUsd(model, {
    tokensIn: totalTokensIn,
    tokensOut: totalTokensOut,
  });

  return {
    report: sanitizedResult.report,
    tokensIn: totalTokensIn,
    tokensOut: totalTokensOut,
    costUsd,
    model: model.model,
    provider: model.provider,
    attempts,
    droppedStrengths: sanitizedResult.droppedStrengths,
    droppedGaps: sanitizedResult.droppedGaps,
  };
}
