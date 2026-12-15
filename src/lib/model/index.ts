import { providers } from './providers';
import { routingTable } from './routing';
import type {
  LanguageModel,
  ModelRole,
  ModelRoute,
  RoutingTable,
} from './types';

export {
  DEFAULT_API_TIMEOUT_MS,
  DEFAULT_CLI_TIMEOUT_MS,
  createModelTimeoutSignal,
  getModelTimeoutMs,
  isTimeoutError,
  type ChatMessage,
  type ChatRole,
  type GenerateOptions,
  type LanguageModel,
  type ModelRole,
  type ModelRoute,
  type RoutingTable,
  type TokenUsage,
} from './types';

function parseModelSpec(raw: string | undefined): ModelRoute | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const slashIdx = trimmed.indexOf('/');
  if (slashIdx <= 0 || slashIdx === trimmed.length - 1) {
    return null;
  }
  return {
    provider: trimmed.slice(0, slashIdx),
    model: trimmed.slice(slashIdx + 1),
  };
}

export function getModel(
  role: ModelRole,
  table: RoutingTable = routingTable,
): LanguageModel {
  let route = table[role];

  if (table === routingTable) {
    const roleOverride = parseModelSpec(
      process.env[`${role.toUpperCase()}_MODEL`],
    );
    const defaultOverride = parseModelSpec(process.env.LOOP_DEFAULT_MODEL);

    if (roleOverride) {
      route = roleOverride;
    } else if (defaultOverride) {
      route = defaultOverride;
    } else if (
      role === 'evaluator' &&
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
