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

  it('prices subscription CLI providers at zero incremental USD cost', () => {
    expect(
      calculateCostUsd(
        { provider: 'claude-cli', model: 'opus' },
        { tokensIn: 100_000, tokensOut: 10_000 },
      ),
    ).toBe(0);
    expect(
      calculateCostUsd(
        { provider: 'gemini-cli', model: 'gemini-2.5-pro' },
        { tokensIn: 100_000, tokensOut: 10_000 },
      ),
    ).toBe(0);
    expect(
      calculateCostUsd(
        { provider: 'agy-cli', model: 'gemini-4-carbon-low' },
        { tokensIn: 100_000, tokensOut: 10_000 },
      ),
    ).toBe(0);
  });
});

describe('routing table pricing coverage', () => {
  it('prices every routed model', () => {
    expect(unpricedRoutes()).toEqual([]);
  });
});
