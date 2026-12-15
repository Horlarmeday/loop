import { routingTable } from './routing';
import type { ModelRole, RoutingTable, TokenUsage } from './types';

export interface ModelPrice {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

/**
 * Published per-million-token rates, keyed by `provider/model`.
 *
 * ! ADR-0007 prices per session, not per token — these rates are the provider
 * ! list prices those session figures were derived from and must be updated
 * ! whenever the routing table gains a model.
 */
export const modelPrices: Record<string, ModelPrice> = {
  'gemini/gemini-3.8-flash': {
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
  },
  'anthropic/claude-sonnet-5': {
    inputPerMillionUsd: 6,
    outputPerMillionUsd: 30,
  },
  'anthropic/claude-opus-5': {
    inputPerMillionUsd: 15,
    outputPerMillionUsd: 75,
  },
};

export class UnknownModelPriceError extends Error {
  readonly provider: string;
  readonly model: string;

  constructor(provider: string, model: string) {
    super(`No price registered for "${provider}/${model}"`);
    this.name = 'UnknownModelPriceError';
    this.provider = provider;
    this.model = model;
  }
}

export const SUBSCRIPTION_CLI_PROVIDERS = new Set([
  'agy-cli',
  'claude-cli',
  'gemini-cli',
]);

export function getModelPrice(provider: string, model: string): ModelPrice {
  if (SUBSCRIPTION_CLI_PROVIDERS.has(provider)) {
    return { inputPerMillionUsd: 0, outputPerMillionUsd: 0 };
  }
  const price = modelPrices[`${provider}/${model}`];
  if (!price) {
    throw new UnknownModelPriceError(provider, model);
  }
  return price;
}

/**
 * Costs a call against the price of the model that actually served it, so a
 * routing change carries its own cost change rather than silently billing at
 * the previous model's rate.
 */
export function calculateCostUsd(
  target: { provider: string; model: string },
  usage: TokenUsage | null,
): number {
  if (!usage) {
    return 0;
  }
  const price = getModelPrice(target.provider, target.model);
  return (
    (usage.tokensIn * price.inputPerMillionUsd) / 1_000_000 +
    (usage.tokensOut * price.outputPerMillionUsd) / 1_000_000
  );
}

/**
 * Every routed model must be priced; asserted by a test so adding a route
 * without a price fails in CI rather than at runtime.
 */
export function unpricedRoutes(
  table: RoutingTable = routingTable,
): { role: ModelRole; provider: string; model: string }[] {
  return (Object.keys(table) as ModelRole[])
    .map((role) => ({ role, ...table[role] }))
    .filter(({ provider, model }) => !modelPrices[`${provider}/${model}`]);
}
