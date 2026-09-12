import type { RoutingTable } from './types';

export const routingTable: RoutingTable = {
  interviewer: { provider: 'gemini', model: 'gemini-3.8-flash' },
  tutor: { provider: 'gemini', model: 'gemini-3.8-flash' },
  planner: { provider: 'gemini', model: 'gemini-3.8-flash' },
  grader: { provider: 'gemini', model: 'gemini-3.8-flash' },
  evaluator: { provider: 'anthropic', model: 'claude-opus-5' },
};
