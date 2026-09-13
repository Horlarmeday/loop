export type SessionStyle = 'startup' | 'big tech' | 'tough';

export type SessionLength = 'quick' | 'standard' | 'deep';

export interface SessionConfig {
  topic: string;
  style: SessionStyle;
  length: SessionLength;
  difficulty: number;
  practice: boolean;
  probeBudget: number;
  turnCap: number;
}

export interface SessionConfigInput {
  topic: string;
  style: SessionStyle;
  length: SessionLength;
}
