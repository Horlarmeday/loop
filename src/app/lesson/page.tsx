import { getConcept } from '@/lib/curriculum';
import { TOPIC_IDS, topicLabel, type TopicId } from '@/lib/session/labels';
import { LessonLauncher, type LessonAutoStartTarget } from './lesson-launcher';

export const dynamic = 'force-dynamic';

export interface LessonEntryPageProps {
  searchParams?: Promise<{ concept?: string; topic?: string }>;
}

export default async function LessonEntryPage(props: LessonEntryPageProps) {
  const params = props.searchParams ? await props.searchParams : undefined;
  const rawConcept = params?.concept?.trim();
  const rawTopic = params?.topic?.trim();

  if (rawConcept) {
    const concept = await getConcept(rawConcept);
    if (!concept) {
      return <LessonLauncher invalidConcept={rawConcept} />;
    }

    const autoStart: LessonAutoStartTarget = {
      conceptId: concept.id,
      conceptTitle: concept.title,
      topicId: concept.topicId,
      topicTitle: topicLabel(concept.topicId),
    };
    return <LessonLauncher autoStart={autoStart} />;
  }

  if (rawTopic && (TOPIC_IDS as readonly string[]).includes(rawTopic)) {
    const autoStart: LessonAutoStartTarget = {
      topicId: rawTopic as TopicId,
      topicTitle: topicLabel(rawTopic),
    };
    return <LessonLauncher autoStart={autoStart} />;
  }

  return <LessonLauncher />;
}
