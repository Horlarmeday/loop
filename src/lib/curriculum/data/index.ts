import { CurriculumGraph } from '../types';
import { behavioralConcepts, behavioralTopic } from './behavioral';
import {
  frontendInternalsConcepts,
  frontendInternalsTopic,
} from './frontend-internals';
import { postgresConcepts, postgresTopic } from './postgres';
import { systemDesignConcepts, systemDesignTopic } from './system-design';

export const authoredTopics = [
  systemDesignTopic,
  frontendInternalsTopic,
  postgresTopic,
  behavioralTopic,
];

export const authoredConcepts = [
  ...systemDesignConcepts,
  ...frontendInternalsConcepts,
  ...postgresConcepts,
  ...behavioralConcepts,
];

export const authoredCurriculum: CurriculumGraph = {
  topics: authoredTopics,
  concepts: authoredConcepts,
};

export {
  systemDesignTopic,
  systemDesignConcepts,
  frontendInternalsTopic,
  frontendInternalsConcepts,
  postgresTopic,
  postgresConcepts,
  behavioralTopic,
  behavioralConcepts,
};
