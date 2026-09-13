import { providers } from './providers';
import { routingTable } from './routing';
import type { LanguageModel, ModelRole, RoutingTable } from './types';

export type {
  ChatMessage,
  ChatRole,
  GenerateOptions,
  LanguageModel,
  ModelRole,
  ModelRoute,
  RoutingTable,
  TokenUsage,
} from './types';

export function getModel(
  role: ModelRole,
  table: RoutingTable = routingTable,
): LanguageModel {
  let route = table[role];

  if (role === 'evaluator') {
    if (process.env.EVALUATOR_MODEL) {
      const [provider, model] = process.env.EVALUATOR_MODEL.split('/');
      if (provider && model) {
        route = { provider, model };
      }
    } else if (
      route.provider === 'anthropic' &&
      !process.env.ANTHROPIC_API_KEY &&
      process.env.NODE_ENV !== 'production'
    ) {
      route = { provider: 'gemini', model: 'gemini-3.8-flash' };
    }
  }

  const factory = providers[route.provider];
  if (!factory) {
    throw new Error(
      `No adapter registered for provider "${route.provider}" (role "${role}")`,
    );
  }
  return factory(route.model);
}
