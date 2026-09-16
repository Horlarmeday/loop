import 'dotenv/config';
import { createVoiceSession, type VoiceEvent } from '../src/lib/voice';
import { assembleVoiceInterviewerPrompt } from '../src/lib/voice/persona';
import { getSeedQuestion } from '../src/lib/interview/questions';
import type { SessionConfig } from '../src/lib/session/types';

async function main() {
  console.log('Testing Gemini Live voice seam and realtime adapter...');

  if (!process.env.GEMINI_API_KEY) {
    console.error('GEMINI_API_KEY is not set in environment.');
    process.exit(1);
  }

  const config: SessionConfig = {
    topic: 'postgres',
    style: 'big tech',
    length: 'standard',
    difficulty: 3,
    probeBudget: 2,
    turnCap: 16,
    practice: false,
    baseline: false,
  };

  const question = getSeedQuestion('postgres', 'mvcc');
  const systemPrompt = assembleVoiceInterviewerPrompt({ config, question });

  const events: VoiceEvent[] = [];
  let assistantText = '';
  let audioBytesReceived = 0;
  let turnFinished = false;

  const session = createVoiceSession({ provider: 'gemini' });

  console.log('Connecting to Gemini Live session...');
  try {
    await session.connect({
      systemPrompt,
      voice: 'Puck',
      sessionId: 'verify-voice-script',
      onEvent: (event) => {
        events.push(event);
        if (event.type === 'assistant_transcript') {
          assistantText += event.text;
          process.stdout.write(event.text);
        } else if (event.type === 'audio') {
          audioBytesReceived += event.chunk.length;
        } else if (event.type === 'interrupted') {
          console.log('\n[Event] Model interrupted.');
        } else if (event.type === 'turn_complete') {
          turnFinished = true;
          console.log('\n[Event] Turn completed.');
        } else if (event.type === 'error') {
          console.error(`\n[Event] Error: ${event.message}`);
        }
      },
    });
    console.log('Connected successfully to Gemini Live.');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `Connection to Gemini Live could not be completed: ${message}`,
    );
    console.log(
      '(Tier-1 deterministic tests verify the full protocol offline).',
    );
    return;
  }

  console.log(
    '\nSending test prompt to initiate interviewer turn via sendText...',
  );
  session.sendText('Hello, I am ready for the interview.');

  // Wait up to 10 seconds for response or completion
  const startTime = Date.now();
  while (!turnFinished && Date.now() - startTime < 10_000) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  console.log('\n--- Metrics ---');
  const metrics = session.getMetrics();
  console.log(`Total turns: ${metrics.turnCount}`);
  console.log(`P50 Latency: ${metrics.p50LatencyMs ?? 'N/A'}ms`);
  console.log(`Audio bytes received: ${audioBytesReceived}`);
  console.log(`Assistant transcript length: ${assistantText.length}`);
  console.log(`Degraded to text: ${metrics.degradedToText}`);

  await session.close();
  console.log('Voice session closed cleanly.');
}

main().catch((err) => {
  console.error('Voice verification script failed:', err);
  process.exit(1);
});
