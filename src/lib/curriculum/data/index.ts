import { CurriculumGraph } from '../types';
import {
  backendRestApisConcepts,
  backendRestApisTopic,
} from './backend-rest-apis';
import { behavioralConcepts, behavioralTopic } from './behavioral';
import {
  frontendInternalsConcepts,
  frontendInternalsTopic,
} from './frontend-internals';
import { nodejsConcepts, nodejsTopic } from './nodejs';
import { postgresConcepts, postgresTopic } from './postgres';
import { systemDesignConcepts, systemDesignTopic } from './system-design';

export const authoredTopics = [
  systemDesignTopic,
  frontendInternalsTopic,
  postgresTopic,
  behavioralTopic,
  backendRestApisTopic,
  nodejsTopic,
];

export const authoredConcepts = [
  ...systemDesignConcepts,
  ...frontendInternalsConcepts,
  ...postgresConcepts,
  ...behavioralConcepts,
  ...backendRestApisConcepts,
  ...nodejsConcepts,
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
  backendRestApisTopic,
  backendRestApisConcepts,
  nodejsTopic,
  nodejsConcepts,
};
