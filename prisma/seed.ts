import 'dotenv/config';
import {
  authoredConcepts,
  authoredCurriculum,
  authoredTopics,
} from '../src/lib/curriculum/data';
import { validate } from '../src/lib/curriculum/validate';
import { prisma } from '../src/lib/db';

export async function seed(): Promise<{
  topicsSeeded: number;
  conceptsSeeded: number;
}> {
  console.log('Validating authored curriculum graph before seeding...');
  validate(authoredCurriculum);
  console.log(
    `Curriculum graph valid: ${authoredTopics.length} topics, ${authoredConcepts.length} concepts.`,
  );

  console.log('Upserting topics...');
  for (const topic of authoredTopics) {
    await prisma.topic.upsert({
      where: { id: topic.id },
      update: { title: topic.title },
      create: { id: topic.id, title: topic.title },
    });
  }

  console.log('Upserting concepts...');
  for (const concept of authoredConcepts) {
    await prisma.concept.upsert({
      where: { id: concept.id },
      update: {
        topicId: concept.topicId,
        title: concept.title,
        summary: concept.summary,
        dependsOn: concept.dependsOn,
        interviewW: concept.interviewW,
      },
      create: {
        id: concept.id,
        topicId: concept.topicId,
        title: concept.title,
        summary: concept.summary,
        dependsOn: concept.dependsOn,
        interviewW: concept.interviewW,
      },
    });
  }

  console.log(
    `Seeded successfully: ${authoredTopics.length} topics, ${authoredConcepts.length} concepts.`,
  );
  return {
    topicsSeeded: authoredTopics.length,
    conceptsSeeded: authoredConcepts.length,
  };
}

if (process.argv[1]?.endsWith('seed.ts')) {
  seed()
    .then(async () => {
      await prisma.$disconnect();
    })
    .catch(async (e) => {
      console.error('Seed failed:', e);
      await prisma.$disconnect();
      process.exit(1);
    });
}
