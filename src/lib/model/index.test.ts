import { describe, expect, it } from 'vitest';
import { getModel } from './index';
import { routingTable } from './routing';
import type { RoutingTable } from './types';

describe('getModel', () => {
  it('returns the adapter named by the routing table', () => {
    const model = getModel('interviewer');
    expect(model.provider).toBe('gemini');
    expect(model.model).toBe('gemini-3.8-flash');
  });

  it('returns a different adapter when the role is rerouted', () => {
    const rerouted: RoutingTable = {
      ...routingTable,
      interviewer: { provider: 'gemini', model: 'gemini-3.5-flash' },
    };
    expect(getModel('interviewer', rerouted).model).toBe('gemini-3.5-flash');
  });

  it('throws for a role routed to a provider with no adapter', () => {
    expect(() => getModel('evaluator')).toThrow(/anthropic/);
  });
});
