import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { authoredTopics } from '../src/lib/curriculum/data';
import {
  checkCurrentRubricAnchors,
  DEFAULT_VARIANCE_RUNS,
  DIMENSION_KEYS,
  estimateGoldenGateCost,
  getGoldenFixturesForTopics,
  runGoldenGate,
  type GoldenGateReport,
} from '../src/lib/evaluator/golden';
import { getModel } from '../src/lib/model';
import { routingTable } from '../src/lib/model/routing';
import { TOPIC_IDS, type TopicId } from '../src/lib/session/labels';

interface CliArgs {
  topicIds: TopicId[];
  runs: number;
  modelSpec?: string;
  delayMs: number;
  dryRun: boolean;
  jsonPath?: string;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  const topicIds: TopicId[] = [];
  let runs = DEFAULT_VARIANCE_RUNS;
  let modelSpec: string | undefined;
  let delayMs = 0;
  let dryRun = false;
  let jsonPath: string | undefined;

  const validTopics = new Set<string>(TOPIC_IDS);

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--topic' && args[i + 1]) {
      const raw = args[++i];
      for (const part of raw.split(',')) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        if (!validTopics.has(trimmed)) {
          throw new Error(
            `Unknown topic "${trimmed}". Valid topics: ${TOPIC_IDS.join(', ')}`,
          );
        }
        topicIds.push(trimmed as TopicId);
      }
    } else if (arg === '--runs' && args[i + 1]) {
      const parsed = Number.parseInt(args[++i], 10);
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new Error(`Invalid --runs value: "${args[i]}"`);
      }
      runs = parsed;
    } else if (arg === '--model' && args[i + 1]) {
      modelSpec = args[++i];
    } else if (arg === '--delay-ms' && args[i + 1]) {
      const parsed = Number.parseInt(args[++i], 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid --delay-ms value: "${args[i]}"`);
      }
      delayMs = parsed;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--json' && args[i + 1]) {
      jsonPath = args[++i];
    } else if (arg === '--help' || arg === '-h') {
      console.log(`Usage: pnpm eval:gate [options]

Options:
  --topic <id[,id2]>   Filter to specific topic(s) (default: all ${authoredTopics.length})
  --runs <n>           Runs per golden transcript (default: ${DEFAULT_VARIANCE_RUNS})
  --model <prov/model> Override evaluator model (e.g. anthropic/claude-sonnet-5, claude-cli/opus, gemini-cli/default)
  --delay-ms <ms>      Pause between calls (default: 0)
  --dry-run            Validate fixtures/rubrics and print cost estimate only
  --json <path>        Write full JSON report to file`);
      process.exit(0);
    } else {
      throw new Error(`Unknown or incomplete flag: "${arg}"`);
    }
  }

  return {
    topicIds: Array.from(new Set(topicIds)),
    runs,
    modelSpec,
    delayMs,
    dryRun,
    jsonPath,
  };
}

function resolveEvaluatorModel(modelSpec?: string) {
  if (!modelSpec) {
    return getModel('evaluator');
  }
  const slashIdx = modelSpec.indexOf('/');
  if (slashIdx <= 0 || slashIdx === modelSpec.length - 1) {
    throw new Error(
      `Invalid --model "${modelSpec}". Expected format: "<provider>/<model>"`,
    );
  }
  const provider = modelSpec.slice(0, slashIdx);
  const model = modelSpec.slice(slashIdx + 1);
  return getModel('evaluator', {
    ...routingTable,
    evaluator: { provider, model },
  });
}

function printReport(report: GoldenGateReport): void {
  console.log('\n=== Tier-2 Evaluator Quality Gate Report ===');
  console.log(
    `Model:           ${report.model.provider}/${report.model.model}`,
  );
  console.log(`Runs/transcript: ${report.runsPerTranscript}`);
  console.log(`Max spread:      +/-${report.maxAllowedSpread}`);
  console.log(`Min rank gap:    ${report.minRankingGap}`);
  console.log(
    `Rubric anchors:  ${report.rubricAnchors.passed ? 'PASS' : 'FAIL'}`,
  );
  if (!report.rubricAnchors.passed) {
    for (const issue of report.rubricAnchors.issues) {
      console.log(`  - ${issue}`);
    }
  }

  for (const topic of report.topics) {
    console.log(
      `\n--- Topic: ${topic.topicId} (${topic.passed ? 'PASS' : 'FAIL'}) ---`,
    );
    const r = topic.ranking;
    console.log(
      `  Ranking means: strong=${r.meanOverallByQuality.strong ?? 'n/a'} | mediocre=${r.meanOverallByQuality.mediocre ?? 'n/a'} | weak=${r.meanOverallByQuality.weak ?? 'n/a'} (margins: ${r.strongVsMediocreMargin ?? 'n/a'}, ${r.mediocreVsWeakMargin ?? 'n/a'}) [${r.passed ? 'PASS' : 'FAIL'}]`,
    );

    for (const t of topic.transcripts) {
      const dims = DIMENSION_KEYS.map((k) => {
        const d = t.variance.dimensions[k];
        return `${k}=[${d.scores.join(',')}] (s=${d.spread})`;
      }).join(' | ');
      const ov = t.variance.overall;
      console.log(
        `  [${t.passed ? 'PASS' : 'FAIL'}] ${t.quality.padEnd(8)} overall=[${ov.scores.join(',')}] mean=${ov.mean} spread=${ov.spread} band=${t.banding.expectedBand[0]}-${t.banding.expectedBand[1]} | ${dims}`,
      );
      if (t.failures.length > 0) {
        for (const failure of t.failures) {
          console.log(`    ! ${failure}`);
        }
      }
    }
    if (r.failures.length > 0) {
      for (const failure of r.failures) {
        console.log(`    ! ${failure}`);
      }
    }
  }

  console.log('\n=== Summary ===');
  console.log(`Total calls:  ${report.totalCalls}`);
  console.log(
    `Total tokens: ${report.totalTokensIn} in / ${report.totalTokensOut} out`,
  );
  console.log(`Total cost:   $${report.totalCostUsd.toFixed(4)}`);
  console.log(`Gate result:  ${report.passed ? 'PASS' : 'FAIL'}`);
}

async function main() {
  const args = parseArgs();
  const fixtures = getGoldenFixturesForTopics(args.topicIds);
  const anchors = checkCurrentRubricAnchors();

  if (args.dryRun) {
    const estimate = estimateGoldenGateCost({
      fixtures,
      runsPerTranscript: args.runs,
    });

    console.log('=== Tier-2 Evaluator Quality Gate (Dry Run) ===');
    console.log(`Topics selected: ${estimate.topicsCount}`);
    console.log(`Fixtures:        ${estimate.fixturesCount}`);
    console.log(`Runs/transcript: ${estimate.runsPerTranscript}`);
    console.log(`Total calls:     ${estimate.totalCalls}`);
    console.log(`Rubric anchors:  ${anchors.passed ? 'PASS' : 'FAIL'}`);
    if (!anchors.passed) {
      for (const issue of anchors.issues) {
        console.log(`  - ${issue}`);
      }
    }
    console.log('\nEstimated cost by evaluator model:');
    for (const entry of estimate.estimates) {
      const uncached =
        entry.uncachedCostUsd !== null
          ? `$${entry.uncachedCostUsd.toFixed(4)}`
          : 'n/a';
      const cached =
        entry.promptCachedCostUsd !== null
          ? `$${entry.promptCachedCostUsd.toFixed(4)}`
          : 'n/a';
      console.log(
        `  - ${entry.provider}/${entry.model}: ${entry.calls} calls (~${entry.estimatedInputTokens} in / ~${entry.estimatedOutputTokens} out) | uncached=${uncached} | prompt-cached=${cached}${entry.pricingNote ? ` (${entry.pricingNote})` : ''}`,
      );
    }

    if (args.jsonPath) {
      const absPath = resolve(args.jsonPath);
      mkdirSync(dirname(absPath), { recursive: true });
      writeFileSync(
        absPath,
        JSON.stringify({ dryRun: true, anchors, estimate }, null, 2),
      );
      console.log(`\nWrote dry-run report to ${absPath}`);
    }
    return;
  }

  const configuredRoute = routingTable.evaluator;
  const model = resolveEvaluatorModel(args.modelSpec);
  if (model.provider === 'claude-cli' || model.provider === 'gemini-cli') {
    console.warn(
      `Note: Running via local ${model.provider} subscription ($0 incremental API cost; uses CLI default temperature since CLI does not expose --temperature 0).`,
    );
  } else if (
    !args.modelSpec &&
    !process.env.EVALUATOR_MODEL &&
    (model.provider !== configuredRoute.provider ||
      model.model !== configuredRoute.model)
  ) {
    console.warn(
      `Note: Default evaluator route ${configuredRoute.provider}/${configuredRoute.model} fell back to ${model.provider}/${model.model} (ANTHROPIC_API_KEY not set in non-production).`,
    );
  }

  console.log(
    `Running Tier-2 evaluator gate: ${fixtures.length} fixtures x ${args.runs} runs = ${fixtures.length * args.runs} calls on ${model.provider}/${model.model}...`,
  );

  const report = await runGoldenGate({
    topicIds: args.topicIds,
    runsPerTranscript: args.runs,
    modelOverride: model,
    delayMs: args.delayMs,
    onRetry: (ev) => {
      console.warn(
        `  ! Transient availability error on ${ev.fixtureId} run ${ev.runIndex + 1} (${ev.message}); retry ${ev.attempt}/${ev.maxRetries} in ${Math.round(ev.waitMs / 1000)}s...`,
      );
    },
    onProgress: (ev) => {
      console.log(
        `  [${ev.completedCalls}/${ev.totalCalls}] ${ev.fixtureId} run ${ev.runIndex + 1}/${ev.totalRunsForFixture} -> overall=${ev.result.report.overall} dims=(${ev.result.report.dimensions.correctness},${ev.result.report.dimensions.depth},${ev.result.report.dimensions.tradeoffs},${ev.result.report.dimensions.communication})`,
      );
    },
  });

  printReport(report);

  if (args.jsonPath) {
    const absPath = resolve(args.jsonPath);
    mkdirSync(dirname(absPath), { recursive: true });
    writeFileSync(absPath, JSON.stringify(report, null, 2));
    console.log(`\nWrote JSON report to ${absPath}`);
  }

  if (!report.passed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(
    'Tier-2 evaluator gate failed with error:',
    err instanceof Error ? err.message : String(err),
  );
  process.exit(1);
});
