import { getConceptsByTopic } from '../curriculum';
import { prisma } from '../db';
import type { Concept, Question } from '@prisma/client';
import type { DbClient } from './service';
import type { QuestionKind } from './types';

export type QuestionWithConcept = Question & { concept: Concept };

export type ApprovalAction = 'approve' | 'reject' | 'skip' | 'quit';

export async function getUnapprovedQuestionsForTopic(
  topicId: string,
  kind?: QuestionKind,
  db: DbClient = prisma,
): Promise<QuestionWithConcept[]> {
  const concepts = await getConceptsByTopic(topicId);
  if (concepts.length === 0) {
    return [];
  }

  const conceptIds = concepts.map((c) => c.id);

  return db.question.findMany({
    where: {
      conceptId: { in: conceptIds },
      approved: false,
      ...(kind ? { kind } : {}),
    },
    include: {
      concept: true,
    },
    orderBy: { createdAt: 'asc' },
  });
}

export async function approveQuestion(
  questionId: string,
  db: DbClient = prisma,
): Promise<Question> {
  return db.question.update({
    where: { id: questionId },
    data: { approved: true },
  });
}

export async function rejectQuestion(
  questionId: string,
  db: DbClient = prisma,
): Promise<Question> {
  return db.question.delete({
    where: { id: questionId },
  });
}

export async function applyApprovalAction(
  questionId: string,
  action: ApprovalAction,
  db: DbClient = prisma,
): Promise<'approved' | 'rejected' | 'skipped' | 'quit'> {
  switch (action) {
    case 'approve':
      await approveQuestion(questionId, db);
      return 'approved';
    case 'reject':
      await rejectQuestion(questionId, db);
      return 'rejected';
    case 'skip':
      return 'skipped';
    case 'quit':
      return 'quit';
  }
}
