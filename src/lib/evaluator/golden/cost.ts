import { authoredConcepts } from '../../curriculum/data';
import { calculateCostUsd, UnknownModelPriceError } from '../../model/pricing';
import type { TopicId } from '../../session/labels';
import { assembleEvaluatorPrompt } from '../prompt';
import type { EvaluatorConceptScope } from '../types';
import { DEFAULT_VARIANCE_RUNS } from './bands';
import type {
  CostEstimate,
  CostEstimateEntry,
  GoldenTranscriptFixture,
} from './types';

const CHARS_PER_TOKEN_ESTIMATE = 4;
const ESTIMATED_OUTPUT_TOKENS_PER_CALL = 450;

export const DEFAULT_COST_ESTIMATE_TARGETS: readonly {
  provider: string;
  model: string;
}[] = [
  { provider: 'anthropic', model: 'claude-opus-5' },
  { provider: 'anthropic', model: 'claude-sonnet-5' },
  { provider: 'gemini', model: 'gemini-3.8-flash' },
];

function cachedPrefixRateForProvider(provider: string): number {
  if (provider === 'anthropic') {
    return 0.1;
  }
  if (provider === 'gemini') {
    return 0.25;
  }
  return 1.0;
}

function conceptsForTopic(topicId: TopicId): EvaluatorConceptScope[] {
  return authoredConcepts
    .filter((c) => c.topicId === topicId)
    .map((c) => ({
      id: c.id,
      title: c.title,
      summary: c.summary,
    }));
}

/**
 * Estimates total calls, token volume, and USD cost (both uncached upper bound
 * and prompt-cached estimate) for running the golden gate across the given
 * fixtures without invoking any model.
 */
export function estimateGoldenGateCost(opts: {
  fixtures: readonly GoldenTranscriptFixture[];
  runsPerTranscript?: number;
  targets?: readonly { provider: string; model: string }[];
}): CostEstimate {
  const runsPerTranscript = opts.runsPerTranscript ?? DEFAULT_VARIANCE_RUNS;
  const targets = opts.targets ?? DEFAULT_COST_ESTIMATE_TARGETS;

  const byTopic = new Map<TopicId, GoldenTranscriptFixture[]>();
  for (const fixture of opts.fixtures) {
    const list = byTopic.get(fixture.topicId) ?? [];
    list.push(fixture);
    byTopic.set(fixture.topicId, list);
  }

  let totalUncachedInputTokens = 0;
  let totalCachedPrefixTokens = 0;
  let totalVolatileInputTokens = 0;
  let firstCallPrefixTokens = 0;

  for (const [topicId, topicFixtures] of byTopic.entries()) {
    const conceptsInScope = conceptsForTopic(topicId);
    let isFirstTopicCall = true;

    for (const fixture of topicFixtures) {
      const { system, messages } = assembleEvaluatorPrompt({
        conceptsInScope,
        transcript: [...fixture.transcript],
      });
      const systemTokens = Math.ceil(system.length / CHARS_PER_TOKEN_ESTIMATE);
      const userTokens = Math.ceil(
        messages.reduce((sum, m) => sum + m.content.length, 0) /
          CHARS_PER_TOKEN_ESTIMATE,
      );

      for (let run = 0; run < runsPerTranscript; run++) {
        totalUncachedInputTokens += systemTokens + userTokens;
        totalVolatileInputTokens += userTokens;

        if (isFirstTopicCall) {
          firstCallPrefixTokens += systemTokens;
          isFirstTopicCall = false;
        } else {
          totalCachedPrefixTokens += systemTokens;
        }
      }
    }
  }

  const totalCalls = opts.fixtures.length * runsPerTranscript;
  const totalOutputTokens = totalCalls * ESTIMATED_OUTPUT_TOKENS_PER_CALL;

  const estimates: CostEstimateEntry[] = targets.map((target) => {
    try {
      const uncachedCostUsd = calculateCostUsd(target, {
        tokensIn: totalUncachedInputTokens,
        tokensOut: totalOutputTokens,
      });

      const cacheReadMultiplier = cachedPrefixRateForProvider(target.provider);
      const effectiveCachedInputTokens =
        firstCallPrefixTokens +
        totalVolatileInputTokens +
        totalCachedPrefixTokens * cacheReadMultiplier;

      const promptCachedCostUsd = calculateCostUsd(target, {
        tokensIn: effectiveCachedInputTokens,
        tokensOut: totalOutputTokens,
      });

      return {
        provider: target.provider,
        model: target.model,
        calls: totalCalls,
        estimatedInputTokens: totalUncachedInputTokens,
        estimatedOutputTokens: totalOutputTokens,
        uncachedCostUsd,
        promptCachedCostUsd,
      };
    } catch (err) {
      return {
        provider: target.provider,
        model: target.model,
        calls: totalCalls,
        estimatedInputTokens: totalUncachedInputTokens,
        estimatedOutputTokens: totalOutputTokens,
        uncachedCostUsd: null,
        promptCachedCostUsd: null,
        pricingNote:
          err instanceof UnknownModelPriceError
            ? err.message
            : 'Unknown pricing error',
      };
    }
  });

  return {
    topicsCount: byTopic.size,
    fixturesCount: opts.fixtures.length,
    runsPerTranscript,
    totalCalls,
    estimates,
  };
}
