import { describe, expect, it, vi } from 'vitest';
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

  it('returns the anthropic adapter when ANTHROPIC_API_KEY is set', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    try {
      const model = getModel('evaluator');
      expect(model.provider).toBe('anthropic');
      expect(model.model).toBe('claude-opus-5');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('falls back to gemini in development when ANTHROPIC_API_KEY is not set', () => {
    delete process.env.ANTHROPIC_API_KEY;
    vi.stubEnv('NODE_ENV', 'development');
    try {
      const model = getModel('evaluator');
      expect(model.provider).toBe('gemini');
      expect(model.model).toBe('gemini-3.8-flash');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('throws for a role routed to a provider with no adapter', () => {
    const unmapped: RoutingTable = {
      ...routingTable,
      evaluator: { provider: 'unknown-provider', model: 'unknown-model' },
    };
    expect(() => getModel('evaluator', unmapped)).toThrow(/unknown-provider/);
  });
});
