import 'dotenv/config';
import { prisma } from '../src/lib/db';
import {
  generateQuestionsForConcept,
  saveGeneratedQuestions,
} from '../src/lib/questions';

function parseArgs(): { topicId?: string; force: boolean } {
  const args = process.argv.slice(2);
  let topicId: string | undefined;
  let force = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--topic' && args[i + 1]) {
      topicId = args[i + 1];
      i++;
    } else if (args[i] === '--force') {
      force = true;
    }
  }

  return { topicId, force };
}

export async function seedQuestions(): Promise<{
  conceptsProcessed: number;
  questionsGenerated: number;
}> {
  const { topicId, force } = parseArgs();

  console.log('Starting question generation seeding...');
  if (topicId) {
    console.log(`Filtering by topic: "${topicId}"`);
  }
  if (force) {
    console.log(
      'Force mode active: re-generating questions for concepts with existing questions.',
    );
  }

  const concepts = await prisma.concept.findMany({
    where: topicId ? { topicId } : undefined,
    orderBy: [{ topicId: 'asc' }, { id: 'asc' }],
  });

  if (concepts.length === 0) {
    console.log('No concepts found to seed questions for.');
    return { conceptsProcessed: 0, questionsGenerated: 0 };
  }

  console.log(`Found ${concepts.length} concepts.`);

  let conceptsProcessed = 0;
  let questionsGenerated = 0;

  for (let i = 0; i < concepts.length; i++) {
    const concept = concepts[i];
    const [interviewCount, quizCount] = await Promise.all([
      prisma.question.count({
        where: { conceptId: concept.id, kind: 'INTERVIEW' },
      }),
      prisma.question.count({
        where: { conceptId: concept.id, kind: 'QUIZ' },
      }),
    ]);

    const missingInterview = force ? 2 : Math.max(0, 2 - interviewCount);
    const missingQuiz = force ? 2 : Math.max(0, 2 - quizCount);

    if (missingInterview === 0 && missingQuiz === 0) {
      console.log(
        `[${i + 1}/${concepts.length}] Skipping "${concept.id}" (has ${interviewCount} INTERVIEW, ${quizCount} QUIZ questions).`,
      );
      continue;
    }

    console.log(
      `[${i + 1}/${concepts.length}] Generating ${missingInterview} INTERVIEW + ${missingQuiz} QUIZ for "${concept.title}" (${concept.id})...`,
    );

    try {
      const generated = await generateQuestionsForConcept(
        {
          id: concept.id,
          title: concept.title,
          summary: concept.summary,
          topicId: concept.topicId,
        },
        {
          interviewCount: missingInterview,
          quizCount: missingQuiz,
        },
      );

      const saved = await saveGeneratedQuestions(concept.id, generated, prisma);
      questionsGenerated += saved.length;
      conceptsProcessed++;
      console.log(
        `  ✓ Saved ${saved.length} questions for "${concept.id}" (unapproved).`,
      );
    } catch (err) {
      console.error(
        `  ✗ Failed generating questions for "${concept.id}":`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  console.log('\nSeeding Complete:');
  console.log(`  Concepts processed:    ${conceptsProcessed}`);
  console.log(`  Questions generated:   ${questionsGenerated}`);

  return { conceptsProcessed, questionsGenerated };
}

if (process.argv[1]?.endsWith('seed-questions.ts')) {
  seedQuestions()
    .then(async () => {
      await prisma.$disconnect();
    })
    .catch(async (e) => {
      console.error('Seed questions script failed:', e);
      await prisma.$disconnect();
      process.exit(1);
    });
}
