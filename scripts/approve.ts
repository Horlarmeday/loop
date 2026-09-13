import 'dotenv/config';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { getTopics } from '../src/lib/curriculum';
import { prisma } from '../src/lib/db';
import {
  applyApprovalAction,
  getUnapprovedQuestionsForTopic,
} from '../src/lib/questions';
import type { QuestionKind } from '../src/lib/questions';

function parseArgs(): { topicId?: string; kind?: QuestionKind } {
  const args = process.argv.slice(2);
  let topicId: string | undefined;
  let kind: QuestionKind | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--topic' && args[i + 1]) {
      topicId = args[i + 1];
      i++;
    } else if (args[i] === '--kind' && args[i + 1]) {
      const val = args[i + 1].toUpperCase();
      if (val === 'QUIZ' || val === 'INTERVIEW') {
        kind = val;
      }
      i++;
    }
  }

  return { topicId, kind };
}

export async function runApprovalCli(): Promise<void> {
  const rl = readline.createInterface({ input, output });

  try {
    const { kind } = parseArgs();
    let { topicId } = parseArgs();

    if (!topicId) {
      const topics = await getTopics();
      if (topics.length === 0) {
        console.log('No topics found in database. Run `pnpm db:seed` first.');
        return;
      }

      console.log('\nAvailable Topics:');
      topics.forEach((t, idx) =>
        console.log(`  ${idx + 1}. ${t.id} (${t.title})`),
      );

      const answer = await rl.question(
        '\nEnter topic ID or number to review questions: ',
      );
      const trimmed = answer.trim();
      const num = parseInt(trimmed, 10);
      if (!isNaN(num) && num >= 1 && num <= topics.length) {
        topicId = topics[num - 1].id;
      } else if (topics.some((t) => t.id === trimmed)) {
        topicId = trimmed;
      } else {
        console.log(`Topic "${trimmed}" not recognized. Exiting.`);
        return;
      }
    }

    console.log(`\nLoading unapproved questions for topic: "${topicId}"...`);
    const questions = await getUnapprovedQuestionsForTopic(topicId, kind);

    if (questions.length === 0) {
      console.log(
        `✓ No unapproved ${kind ? kind + ' ' : ''}questions found for topic "${topicId}".`,
      );
      return;
    }

    console.log(
      `Found ${questions.length} unapproved question(s) for "${topicId}". Starting review:\n`,
    );

    let approvedCount = 0;
    let rejectedCount = 0;
    let skippedCount = 0;

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      console.log('='.repeat(80));
      console.log(
        `[Question ${i + 1} of ${questions.length}] Topic: ${topicId} | Concept: ${q.concept.title} (${q.conceptId})`,
      );
      console.log(
        `Kind: ${q.kind} | Difficulty: ${q.difficulty}/5 | Source: ${q.source}`,
      );
      console.log('-'.repeat(80));
      console.log('PROMPT:');
      console.log(q.prompt);
      console.log('\nMODEL ANSWER:');
      console.log(q.modelAnswer);
      console.log('='.repeat(80));

      let decisionMade = false;
      while (!decisionMade) {
        const response = await rl.question(
          '[a]pprove / [r]eject (delete) / [s]kip / [q]uit: ',
        );
        const choice = response.trim().toLowerCase();

        if (choice === 'a' || choice === 'approve') {
          await applyApprovalAction(q.id, 'approve');
          approvedCount++;
          console.log('✓ Approved.\n');
          decisionMade = true;
        } else if (choice === 'r' || choice === 'reject') {
          await applyApprovalAction(q.id, 'reject');
          rejectedCount++;
          console.log('✗ Rejected and deleted from database.\n');
          decisionMade = true;
        } else if (choice === 's' || choice === 'skip') {
          skippedCount++;
          console.log('- Skipped.\n');
          decisionMade = true;
        } else if (choice === 'q' || choice === 'quit') {
          console.log('\nExiting review session.');
          printSummary(
            approvedCount,
            rejectedCount,
            skippedCount,
            questions.length - i,
          );
          return;
        } else {
          console.log('Invalid option. Please enter a, r, s, or q.');
        }
      }
    }

    printSummary(approvedCount, rejectedCount, skippedCount, 0);
  } finally {
    rl.close();
    await prisma.$disconnect();
  }
}

function printSummary(
  approved: number,
  rejected: number,
  skipped: number,
  remaining: number,
) {
  console.log('\nReview Summary:');
  console.log(`  Approved:  ${approved}`);
  console.log(`  Rejected:  ${rejected}`);
  console.log(`  Skipped:   ${skipped}`);
  console.log(`  Remaining: ${remaining}`);
}

if (process.argv[1]?.endsWith('approve.ts')) {
  runApprovalCli().catch((err) => {
    console.error('Approval CLI failed:', err);
    process.exit(1);
  });
}
