import { describe, expect, it } from 'vitest';
import {
  UnknownModelPriceError,
  calculateCostUsd,
  unpricedRoutes,
} from './pricing';

describe('calculateCostUsd', () => {
  it('prices a call against the model that served it', () => {
    const cost = calculateCostUsd(
      { provider: 'gemini', model: 'gemini-3.8-flash' },
      { tokensIn: 1_000_000, tokensOut: 1_000_000 },
    );
    expect(cost).toBeCloseTo(0.75, 5);
  });

  it('prices the same usage differently on a costlier model', () => {
    const cost = calculateCostUsd(
      { provider: 'anthropic', model: 'claude-opus-5' },
      { tokensIn: 1_000_000, tokensOut: 1_000_000 },
    );
    expect(cost).toBeCloseTo(90, 5);
  });

  it('returns zero when usage is unavailable', () => {
    expect(
      calculateCostUsd({ provider: 'gemini', model: 'gemini-3.8-flash' }, null),
    ).toBe(0);
  });

  it('throws rather than silently billing an unpriced model at zero', () => {
    expect(() =>
      calculateCostUsd(
        { provider: 'gemini', model: 'gemini-9-unreleased' },
        { tokensIn: 10, tokensOut: 10 },
      ),
    ).toThrowError(UnknownModelPriceError);
  });
});

describe('routing table pricing coverage', () => {
  it('prices every routed model', () => {
    expect(unpricedRoutes()).toEqual([]);
  });
});
