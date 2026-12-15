import type { TopicId } from '@/lib/session/labels';
import type { GoldenTranscriptFixture } from '../types';
import { backendRestApisGoldenFixtures } from './backend-rest-apis';
import { behavioralGoldenFixtures } from './behavioral';
import { frontendInternalsGoldenFixtures } from './frontend-internals';
import { nodejsGoldenFixtures } from './nodejs';
import { postgresGoldenFixtures } from './postgres';
import { systemDesignGoldenFixtures } from './system-design';

export const goldenFixtures: readonly GoldenTranscriptFixture[] = [
  ...systemDesignGoldenFixtures,
  ...frontendInternalsGoldenFixtures,
  ...postgresGoldenFixtures,
  ...behavioralGoldenFixtures,
  ...backendRestApisGoldenFixtures,
  ...nodejsGoldenFixtures,
];

export function getGoldenFixturesByTopic(
  topicId: TopicId,
): readonly GoldenTranscriptFixture[] {
  return goldenFixtures.filter((fixture) => fixture.topicId === topicId);
}

export function getGoldenFixturesForTopics(
  topicIds?: readonly TopicId[],
): readonly GoldenTranscriptFixture[] {
  if (!topicIds || topicIds.length === 0) {
    return goldenFixtures;
  }
  const allowed = new Set(topicIds);
  return goldenFixtures.filter((fixture) => allowed.has(fixture.topicId));
}

export {
  systemDesignGoldenFixtures,
  frontendInternalsGoldenFixtures,
  postgresGoldenFixtures,
  behavioralGoldenFixtures,
  backendRestApisGoldenFixtures,
  nodejsGoldenFixtures,
};
