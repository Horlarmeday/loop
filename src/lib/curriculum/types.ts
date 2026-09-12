export interface TopicDefinition {
  id: string;
  title: string;
}

export interface ConceptDefinition {
  id: string;
  topicId: string;
  title: string;
  summary: string;
  dependsOn: string[];
  interviewW: number;
}

export interface CurriculumGraph {
  topics?: TopicDefinition[];
  concepts: ConceptDefinition[];
}

export type GraphValidationErrorCode =
  | 'DUPLICATE_ID'
  | 'UNRESOLVED_DEPENDENCY'
  | 'CROSS_TOPIC_DEPENDENCY'
  | 'CYCLE'
  | 'ORPHAN';

export class GraphValidationError extends Error {
  readonly code: GraphValidationErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: GraphValidationErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'GraphValidationError';
    this.code = code;
    this.details = details;
  }
}
