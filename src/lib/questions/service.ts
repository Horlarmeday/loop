import { getConcept, getConceptsByTopic } from '../curriculum';
import { prisma } from '../db';
import type { Prisma, Question } from '@prisma/client';
import { generateQuestionsForConcept } from './generate';
import type { QuestionKind } from './types';

export type DbClient = Prisma.TransactionClient | typeof prisma;

export interface GetAvailableQuestionOptions {
  userId: string;
  kind?: QuestionKind;
  excludeQuestionIds?: string[];
  signal?: AbortSignal;
  db?: DbClient;
}

/**
 * Persists a batch of generated questions for a concept.
 */
export async function saveGeneratedQuestions(
  conceptId: string,
  questions: Array<{
    kind: QuestionKind;
    prompt: string;
    modelAnswer: string;
    difficulty?: number;
  }>,
  db: DbClient = prisma,
): Promise<Question[]> {
  if (questions.length === 0) {
    return [];
  }

  if ('$transaction' in db && typeof db.$transaction === 'function') {
    return db.$transaction(
      questions.map((q) =>
        db.question.create({
          data: {
            conceptId,
            kind: q.kind,
            prompt: q.prompt,
            modelAnswer: q.modelAnswer,
            difficulty: q.difficulty ?? 3,
            source: 'generated',
            approved: false,
          },
        }),
      ),
    );
  }

  const created: Question[] = [];
  for (const q of questions) {
    const record = await db.question.create({
      data: {
        conceptId,
        kind: q.kind,
        prompt: q.prompt,
        modelAnswer: q.modelAnswer,
        difficulty: q.difficulty ?? 3,
        source: 'generated',
        approved: false,
      },
    });
    created.push(record);
  }
  return created;
}

/**
 * Returns an unasked question for a specific concept that the user has never seen.
 * Strict preference:
 * 1. Approved unseen questions for this concept.
 * 2. Unapproved unseen questions for this concept.
 * 3. If no unseen questions exist in the DB, lazily generates a fresh batch,
 *    persists them as unapproved, and returns one.
 */
export async function getAvailableQuestionForConcept(
  conceptId: string,
  opts: GetAvailableQuestionOptions,
): Promise<Question> {
  const db = opts.db ?? prisma;
  const kind = opts.kind ?? 'INTERVIEW';
  const excludeIds = opts.excludeQuestionIds ?? [];

  // 1. Query approved candidate questions for this concept that the user has never seen
  const approvedCandidates = await db.question.findMany({
    where: {
      conceptId,
      kind,
      approved: true,
      ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
      exposures: { none: { userId: opts.userId } },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (approvedCandidates.length > 0) {
    return approvedCandidates[
      Math.floor(Math.random() * approvedCandidates.length)
    ];
  }

  // 2. Fall back to unapproved candidate questions
  const unapprovedCandidates = await db.question.findMany({
    where: {
      conceptId,
      kind,
      approved: false,
      ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
      exposures: { none: { userId: opts.userId } },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (unapprovedCandidates.length > 0) {
    return unapprovedCandidates[
      Math.floor(Math.random() * unapprovedCandidates.length)
    ];
  }

  // 3. No unseen questions in cache -> trigger lazy generation
  const concept = await getConcept(conceptId);
  if (!concept) {
    throw new Error(`Concept "${conceptId}" not found in curriculum`);
  }

  const generated = await generateQuestionsForConcept(
    {
      id: concept.id,
      title: concept.title,
      summary: concept.summary,
      topicId: concept.topicId,
    },
    {
      interviewCount: kind === 'INTERVIEW' ? 1 : 0,
      quizCount: kind === 'QUIZ' ? 1 : 0,
      signal: opts.signal,
    },
  );

  const saved = await saveGeneratedQuestions(conceptId, generated, db);
  const matchingKind = saved.filter((q) => q.kind === kind);
  if (matchingKind.length === 0) {
    throw new Error(
      `Lazy generation produced 0 questions of kind "${kind}" for concept "${conceptId}"`,
    );
  }

  return matchingKind[Math.floor(Math.random() * matchingKind.length)];
}

/**
 * Returns an unasked question for a topic that the user has never seen.
 * Strictly prefers approved questions across the topic's concepts before
 * drawing unapproved questions.
 */
export async function getAvailableQuestionForTopic(
  topicId: string,
  opts: GetAvailableQuestionOptions,
): Promise<Question> {
  const db = opts.db ?? prisma;
  const kind = opts.kind ?? 'INTERVIEW';
  const excludeIds = opts.excludeQuestionIds ?? [];

  const concepts = await getConceptsByTopic(topicId);
  if (concepts.length === 0) {
    throw new Error(`No concepts found for topic "${topicId}"`);
  }

  const conceptIds = concepts.map((c) => c.id);

  // 1. Query approved unseen questions across the topic's concepts
  const approvedCandidates = await db.question.findMany({
    where: {
      conceptId: { in: conceptIds },
      kind,
      approved: true,
      ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
      exposures: { none: { userId: opts.userId } },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (approvedCandidates.length > 0) {
    return approvedCandidates[
      Math.floor(Math.random() * approvedCandidates.length)
    ];
  }

  // 2. Fall back to unapproved unseen questions across the topic
  const unapprovedCandidates = await db.question.findMany({
    where: {
      conceptId: { in: conceptIds },
      kind,
      approved: false,
      ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
      exposures: { none: { userId: opts.userId } },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (unapprovedCandidates.length > 0) {
    return unapprovedCandidates[
      Math.floor(Math.random() * unapprovedCandidates.length)
    ];
  }

  // 3. All questions in the topic exhausted or not yet generated:
  // Pick a random concept in this topic and lazily generate a fresh batch
  const targetConcept = concepts[Math.floor(Math.random() * concepts.length)];
  return getAvailableQuestionForConcept(targetConcept.id, opts);
}

/**
 * Returns an unasked question across the candidate active topics.
 * Tries topics in order, returning the question along with the matched topicId.
 */
export async function getAvailableQuestionForActiveTopics(
  topicIds: string[],
  opts: GetAvailableQuestionOptions,
): Promise<{ question: Question; topicId: string }> {
  if (topicIds.length === 0) {
    throw new Error('Active topics cannot be empty');
  }

  for (const topicId of topicIds) {
    if (opts.signal?.aborted) {
      throw opts.signal.reason ?? new Error('Aborted');
    }
    try {
      const question = await getAvailableQuestionForTopic(topicId, opts);
      return { question, topicId };
    } catch (err) {
      if (opts.signal?.aborted) {
        throw err;
      }
      continue;
    }
  }

  throw new Error(
    `No available questions could be found or generated for candidate topics: ${topicIds.join(', ')}`,
  );
}

/**
 * Records that a user was served a question.
 * Exposure is recorded at the point a question is served to prevent recall inflation.
 */
export function recordQuestionExposure(
  opts: { userId: string; questionId: string },
  db: DbClient = prisma,
) {
  return db.userQuestionExposure.upsert({
    where: {
      userId_questionId: {
        userId: opts.userId,
        questionId: opts.questionId,
      },
    },
    create: {
      userId: opts.userId,
      questionId: opts.questionId,
      lastSeenAt: new Date(),
    },
    update: {
      lastSeenAt: new Date(),
    },
  });
}

/**
 * Checks if every question asked in a session was approved.
 * Returns false if ANY asked question was unapproved (triggering half-weight proficiency delta).
 */
export async function isSessionApproved(
  askedQuestionIds: string[],
  db: DbClient = prisma,
): Promise<boolean> {
  if (askedQuestionIds.length === 0) {
    return true;
  }

  const uniqueIds = Array.from(new Set(askedQuestionIds));

  const questions = await db.question.findMany({
    where: {
      id: { in: uniqueIds },
    },
    select: {
      id: true,
      approved: true,
    },
  });

  // If any asked question is unapproved or missing, session is unapproved
  if (questions.length < uniqueIds.length) {
    return false;
  }

  return questions.every((q) => q.approved);
}
