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
  const route = table[role];
  const factory = providers[route.provider];
  if (!factory) {
    throw new Error(
      `No adapter registered for provider "${route.provider}" (role "${role}")`,
    );
  }
  return factory(route.model);
}
