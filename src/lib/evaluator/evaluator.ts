import { getConceptsByTopic } from '@/lib/curriculum';
import { prisma } from '@/lib/db';
import { getModel } from '@/lib/model';
import { calculateCostUsd } from '@/lib/model/pricing';
import type { ChatMessage, LanguageModel } from '@/lib/model/types';
// ! From the module, not the @/lib/interview barrel: the barrel re-exports
// ! service.ts, which pulls the model seam and the Prisma client into the
// ! evaluator's import graph for the sake of one pure parser.
import { parseInterviewState } from '@/lib/interview/machine';
import { buildProficiencyUpserts } from '@/lib/proficiency';
import { isSessionApproved } from '@/lib/questions';
import {
  parseSessionConfig,
  SessionConfigError,
  SessionError,
} from '@/lib/session';
import { assembleEvaluatorPrompt, assembleRetryMessage } from './prompt';
import {
  createReportSchema,
  parseRawReportJson,
  sanitizeReport,
} from './schema';
import type {
  EvaluatorConceptScope,
  EvaluatorResult,
  ReportData,
  SanitizeReportResult,
} from './types';

export interface EvaluateSessionOptions {
  sessionId: string;
  modelOverride?: LanguageModel;
  signal?: AbortSignal;
}

/**
 * Runs the single Evaluator pass for a completed interview session.
 *
 * - Dynamically binds conceptId to session-scoped concepts.
 * - Implements a 1-retry policy with validation error feedback.
 * - Drops and logs any hallucinated concept IDs before persistence.
 * - Persists the Report in Postgres and updates Session cumulative spend.
 * - On terminal failure, marks ReportJob FAILED and preserves the transcript.
 *
 * ! ADR-0003 & ADR-0008: Evaluator runs once per session, never per turn.
 */
export async function evaluateSession(
  opts: EvaluateSessionOptions,
): Promise<EvaluatorResult> {
  const existingReport = await prisma.report.findUnique({
    where: { sessionId: opts.sessionId },
  });

  if (existingReport) {
    return {
      report: {
        dimensions:
          existingReport.dimensions as unknown as ReportData['dimensions'],
        strengths:
          existingReport.strengths as unknown as ReportData['strengths'],
        gaps: existingReport.gaps as unknown as ReportData['gaps'],
        modelAnswer: existingReport.modelAnswer,
        overall: existingReport.overall,
      },
      tokensIn: existingReport.tokensIn,
      tokensOut: existingReport.tokensOut,
      costUsd: existingReport.costUsd,
      model: 'existing',
      provider: 'existing',
      attempts: 1,
      droppedStrengths: [],
      droppedGaps: [],
    };
  }

  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
    include: {
      messages: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (!session) {
    throw new SessionError(
      'NOT_FOUND',
      `Session '${opts.sessionId}' not found`,
    );
  }

  if (session.status === 'ACTIVE') {
    throw new SessionError(
      'NOT_ACTIVE',
      `Cannot evaluate active session '${opts.sessionId}'`,
    );
  }

  if (session.messages.length === 0) {
    throw new Error('Cannot evaluate session with empty transcript');
  }

  const config = parseSessionConfig(session.config);
  const isBaseline = Boolean(session.baseline || config.baseline);
  if (
    isBaseline &&
    (!config.activeTopics || config.activeTopics.length === 0)
  ) {
    throw new SessionConfigError(
      `Baseline session "${session.id}" lacks activeTopics configuration`,
      { code: 'STALE_CONFIG' },
    );
  }
  const topicsToLoad = isBaseline ? config.activeTopics! : [config.topic];

  const topicConceptLists = await Promise.all(
    topicsToLoad.map((t) => getConceptsByTopic(t)),
  );
  const seenConcepts = new Set<string>();
  const concepts: (typeof topicConceptLists)[number] = [];
  for (const c of topicConceptLists.flat()) {
    if (!seenConcepts.has(c.id)) {
      seenConcepts.add(c.id);
      concepts.push(c);
    }
  }

  if (concepts.length === 0) {
    throw new Error(
      `No curriculum concepts found for topic(s) "${topicsToLoad.join(', ')}"`,
    );
  }

  const conceptIds = concepts.map((c) => c.id);
  const conceptsInScope: EvaluatorConceptScope[] = concepts.map((c) => ({
    id: c.id,
    title: c.title,
    summary: c.summary,
  }));

  const transcript: ChatMessage[] = session.messages.map((m) => ({
    role: m.role.toLowerCase() === 'assistant' ? 'assistant' : 'user',
    content: m.content,
  }));

  const model = opts.modelOverride ?? getModel('evaluator');
  const schema = createReportSchema(conceptIds);
  const { system, messages } = assembleEvaluatorPrompt({
    conceptsInScope,
    transcript,
  });

  let totalTokensIn = 0;
  let totalTokensOut = 0;
  let attempts = 0;
  let lastError = '';
  let sanitizedResult: SanitizeReportResult | null = null;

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
    lastError = errorMsg1;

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
      lastError = `Attempt 1: ${errorMsg1}; Attempt 2: ${errorMsg2}`;

      const billedCost = calculateCostUsd(model, {
        tokensIn: totalTokensIn,
        tokensOut: totalTokensOut,
      });

      // Fail the job, preserve transcript and record billed spend
      await prisma.$transaction([
        prisma.reportJob.upsert({
          where: { sessionId: session.id },
          create: {
            sessionId: session.id,
            userId: session.userId,
            status: 'FAILED',
            attempts,
            lastError,
            lockedAt: null,
          },
          update: {
            status: 'FAILED',
            lastError,
            lockedAt: null,
          },
        }),
        prisma.session.update({
          where: { id: session.id },
          data: {
            tokensIn: { increment: totalTokensIn },
            tokensOut: { increment: totalTokensOut },
            costUsd: { increment: billedCost },
          },
        }),
      ]);

      throw new Error(`Evaluator failed after 1 retry: ${lastError}`);
    }
  }

  const costUsd = calculateCostUsd(model, {
    tokensIn: totalTokensIn,
    tokensOut: totalTokensOut,
  });

  // ! ADR-0010: ABANDONED sessions, non-COMPLETED sessions, or sessions ending via
  // ! MANUAL_END write partial: true. Practice and partial sessions train proficiency
  // ! but are excluded from the Readiness Verdict.
  const parsedState = parseInterviewState(session.state);
  const isPartial =
    session.status === 'ABANDONED' ||
    session.status !== 'COMPLETED' ||
    parsedState?.completionReason === 'MANUAL_END' ||
    parsedState?.completionReason === 'ABANDONED';

  // ! ADR-0001 & ADR-0002: If any asked question was unapproved, score delta runs at half weight.
  const isApproved = parsedState?.askedQuestionIds
    ? await isSessionApproved(parsedState.askedQuestionIds, prisma)
    : true;

  let baselineConceptIds: string[] | undefined;
  if (isBaseline) {
    const messageConceptIds = session.messages
      .map((m) => m.conceptId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    let questionConceptIds: string[] = [];
    if (
      parsedState?.askedQuestionIds &&
      parsedState.askedQuestionIds.length > 0
    ) {
      const askedQuestions = await prisma.question.findMany({
        where: { id: { in: parsedState.askedQuestionIds } },
        select: { conceptId: true },
      });
      questionConceptIds = askedQuestions.map((q) => q.conceptId);
    }

    baselineConceptIds = Array.from(
      new Set([...messageConceptIds, ...questionConceptIds]),
    );
  }

  const proficiencyUpsertPromises = await buildProficiencyUpserts(prisma, {
    userId: session.userId,
    report: sanitizedResult.report,
    isApproved,
    baselineConceptIds,
  });

  try {
    await prisma.$transaction([
      prisma.report.create({
        data: {
          sessionId: session.id,
          userId: session.userId,
          overall: sanitizedResult.report.overall,
          dimensions: sanitizedResult.report.dimensions as object,
          strengths: sanitizedResult.report.strengths as object,
          gaps: sanitizedResult.report.gaps as object,
          modelAnswer: sanitizedResult.report.modelAnswer,
          partial: isPartial,
          tokensIn: totalTokensIn,
          tokensOut: totalTokensOut,
          costUsd,
        },
      }),
      prisma.reportJob.upsert({
        where: { sessionId: session.id },
        create: {
          sessionId: session.id,
          userId: session.userId,
          status: 'COMPLETED',
          attempts,
          lockedAt: null,
        },
        update: {
          status: 'COMPLETED',
          lastError: null,
          lockedAt: null,
        },
      }),
      prisma.session.update({
        where: { id: session.id },
        data: {
          tokensIn: { increment: totalTokensIn },
          tokensOut: { increment: totalTokensOut },
          costUsd: { increment: costUsd },
        },
      }),
      ...proficiencyUpsertPromises,
    ]);
  } catch (saveErr) {
    const concurrentReport = await prisma.report.findUnique({
      where: { sessionId: session.id },
    });
    if (concurrentReport) {
      return {
        report: {
          dimensions:
            concurrentReport.dimensions as unknown as ReportData['dimensions'],
          strengths:
            concurrentReport.strengths as unknown as ReportData['strengths'],
          gaps: concurrentReport.gaps as unknown as ReportData['gaps'],
          modelAnswer: concurrentReport.modelAnswer,
          overall: concurrentReport.overall,
        },
        tokensIn: concurrentReport.tokensIn,
        tokensOut: concurrentReport.tokensOut,
        costUsd: concurrentReport.costUsd,
        model: model.model,
        provider: model.provider,
        attempts,
        droppedStrengths: sanitizedResult.droppedStrengths,
        droppedGaps: sanitizedResult.droppedGaps,
      };
    }
    throw saveErr;
  }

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
