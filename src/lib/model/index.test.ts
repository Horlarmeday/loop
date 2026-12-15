import { describe, expect, it, vi } from 'vitest';
import {
  createModelTimeoutSignal,
  getModel,
  getModelTimeoutMs,
  isTimeoutError,
} from './index';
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

  it('supports CLI providers via role-specific and LOOP_DEFAULT_MODEL env overrides', () => {
    vi.stubEnv('EVALUATOR_MODEL', 'claude-cli/opus');
    vi.stubEnv('INTERVIEWER_MODEL', 'gemini-cli/gemini-2.5-pro');
    vi.stubEnv('LOOP_DEFAULT_MODEL', 'gemini-cli/default');

    try {
      const evaluator = getModel('evaluator');
      expect(evaluator.provider).toBe('claude-cli');
      expect(evaluator.model).toBe('opus');

      const interviewer = getModel('interviewer');
      expect(interviewer.provider).toBe('gemini-cli');
      expect(interviewer.model).toBe('gemini-2.5-pro');

      const planner = getModel('planner');
      expect(planner.provider).toBe('gemini-cli');
      expect(planner.model).toBe('default');

      // Explicit custom routing table takes precedence over env overrides
      const custom: RoutingTable = {
        ...routingTable,
        evaluator: { provider: 'anthropic', model: 'claude-opus-5' },
      };
      const explicitEvaluator = getModel('evaluator', custom);
      expect(explicitEvaluator.provider).toBe('anthropic');
      expect(explicitEvaluator.model).toBe('claude-opus-5');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('model timeouts', () => {
  it('uses 90s for CLI providers, 30s for API providers, and honors MODEL_TIMEOUT_MS override', () => {
    delete process.env.MODEL_TIMEOUT_MS;
    expect(getModelTimeoutMs('gemini')).toBe(30_000);
    expect(getModelTimeoutMs('agy-cli')).toBe(90_000);
    expect(getModelTimeoutMs('claude-cli')).toBe(90_000);

    vi.stubEnv('MODEL_TIMEOUT_MS', '45000');
    try {
      expect(getModelTimeoutMs('gemini')).toBe(45_000);
      expect(getModelTimeoutMs('agy-cli')).toBe(45_000);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('composes external AbortSignal and detects TimeoutError cleanly', () => {
    const controller = new AbortController();
    const signal = createModelTimeoutSignal('gemini', controller.signal);
    expect(signal.aborted).toBe(false);
    controller.abort();
    expect(signal.aborted).toBe(true);

    const timeoutErr = new Error('Timed out');
    timeoutErr.name = 'TimeoutError';
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';

    expect(isTimeoutError(timeoutErr)).toBe(true);
    expect(isTimeoutError(abortErr)).toBe(false);
    expect(isTimeoutError('TimeoutError')).toBe(false);
  });
});
