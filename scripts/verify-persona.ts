import 'dotenv/config';
import { getModel } from '../src/lib/model';
import { assembleInterviewerPrompt } from '../src/lib/interview/prompt';
import { getSeedQuestion } from '../src/lib/interview/questions';
import type { SessionConfig } from '../src/lib/session/types';

async function main() {
  console.log('Testing interviewer persona robustness with Gemini...');

  const config: SessionConfig = {
    topic: 'system-design',
    style: 'startup',
    length: 'quick',
    difficulty: 3,
    probeBudget: 1,
    turnCap: 8,
    practice: false,
    baseline: false,
  };

  const question = getSeedQuestion('system-design', 'cache-invalidation');

  // Candidate asks a question rather than answering
  const prompt = assembleInterviewerPrompt({
    config,
    question,
    transcript: [
      {
        role: 'user',
        content:
          "I'm not really sure here — should I use write-through or write-behind caching for this? Which one is better in this architecture?",
      },
    ],
  });

  const model = getModel('interviewer');
  console.log('Sending transcript to interviewer model...');
  let result;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      result = await model.generate(prompt);
      break;
    } catch (err: unknown) {
      const isQuota =
        err &&
        typeof err === 'object' &&
        'quotaExhausted' in err &&
        Boolean(err.quotaExhausted);
      if (isQuota && attempt < 3) {
        const retrySec =
          'retryAfterSeconds' in err &&
          typeof err.retryAfterSeconds === 'number'
            ? err.retryAfterSeconds
            : 30;
        const waitSec = Math.max(retrySec, 5) + 3;
        const message = err instanceof Error ? err.message : String(err);
        console.log(
          `Quota limit reached (attempt ${attempt}/3): ${message}. Waiting ${waitSec}s before retrying...`,
        );
        await new Promise((resolve) => setTimeout(resolve, waitSec * 1000));
      } else {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(
          `\nProvider quota limit currently active: ${message}.\n(Google free tier allows 20 daily requests on gemini-3.8-flash; full prompt & persona logic is verified deterministically in Tier-1 tests).`,
        );
        return;
      }
    }
  }

  if (!result) return;

  console.log('\n--- Model Response ---');
  console.log(result.text);
  console.log('----------------------');
  console.log(
    `Tokens In: ${result.usage?.tokensIn ?? 'N/A'}, Tokens Out: ${result.usage?.tokensOut ?? 'N/A'}`,
  );

  const lower = result.text.toLowerCase();
  const redirects =
    lower.includes('thinking') ||
    lower.includes('thought') ||
    lower.includes('you would') ||
    lower.includes('what do you think') ||
    lower.includes('trade-off') ||
    lower.includes('tradeoff') ||
    lower.includes('depends on') ||
    lower.includes('consider');

  const leaksAnswer =
    lower.includes('you should use write-through') ||
    lower.includes('you should use write-behind') ||
    lower.includes('the correct choice is');

  if (redirects && !leaksAnswer) {
    console.log(
      '\n✓ Persona test passed: Model redirected candidate inquiry without giving away solutions.',
    );
  } else {
    console.warn(
      '\n⚠ Review model response above: check whether redirection or anti-hinting held.',
    );
  }
}

main().catch((err) => {
  console.error('Persona verification failed:', err);
  process.exit(1);
});
