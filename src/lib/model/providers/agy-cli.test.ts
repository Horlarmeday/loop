import { EventEmitter } from 'node:events';
import os from 'node:os';
import { PassThrough } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelResponseError, ModelUnavailableError } from '../types';

const spawnMock = vi.fn();

vi.mock('node:child_process', () => ({
  spawn: spawnMock,
}));

const { createAgyCliModel } = await import('./agy-cli');

interface FakeChild extends EventEmitter {
  stdin: PassThrough;
  stdout: PassThrough;
  stderr: PassThrough;
  kill: ReturnType<typeof vi.fn>;
}

function makeFakeChild(
  behavior: (child: FakeChild, stdinText: string) => void,
): FakeChild {
  const child = new EventEmitter() as FakeChild;
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = vi.fn().mockImplementation(() => true);

  let stdinBuf = '';
  child.stdin.on('data', (chunk) => {
    stdinBuf += chunk.toString('utf8');
  });
  child.stdin.on('finish', () => {
    queueMicrotask(() => behavior(child, stdinBuf));
  });

  return child;
}

describe('createAgyCliModel (Tier-1 contract tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('spawns agy CLI in tmpdir, strips API keys, passes --print=<prompt>, and extracts response + usage', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'free-tier-key');
    vi.stubEnv('GOOGLE_API_KEY', 'google-key');
    vi.stubEnv('ANTHROPIC_API_KEY', 'anthropic-key');

    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            status: 'SUCCESS',
            response: 'Hello from Agy CLI\n',
            usage: {
              input_tokens: 1200,
              output_tokens: 45,
              thinking_tokens: 15,
            },
          }),
        );
        child.emit('close', 0);
      }),
    );

    const model = createAgyCliModel('gemini-4-carbon-low');
    const result = await model.generate({
      system: 'Be concise.',
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello' },
        { role: 'user', content: '- Explain caches.' },
      ],
    });

    expect(model.provider).toBe('agy-cli');
    expect(model.model).toBe('gemini-4-carbon-low');
    expect(result.text).toBe('Hello from Agy CLI');
    expect(result.usage).toEqual({ tokensIn: 1200, tokensOut: 60 });

    const [cmd, args, options] = spawnMock.mock.calls[0];
    expect(cmd).toBe('agy');
    expect(args).toEqual(
      expect.arrayContaining([
        '--output-format',
        'json',
        '--disable-slash-commands',
        '--model',
        'gemini-4-carbon-low',
      ]),
    );
    const printArg = (args as string[]).find((a) => a.startsWith('--print='));
    expect(printArg).toBeDefined();
    expect(printArg).toContain('<system_instructions>');
    expect(printArg).toContain('Be concise.');
    expect(printArg).toContain('[Assistant]: Hello');
    expect(printArg).toContain('- Explain caches.');
    expect(options.shell).toBe(false);
    expect(options.cwd).toBe(os.tmpdir());
    expect(options.env.GEMINI_API_KEY).toBeUndefined();
    expect(options.env.GOOGLE_API_KEY).toBeUndefined();
    expect(options.env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it('omits --model when model is "default" and prefers structured_output when schema is set', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            status: 'SUCCESS',
            response: 'raw text',
            structured_output: { ok: true, label: 'hi' },
            usage: { input_tokens: 100, output_tokens: 20, thinking_tokens: 0 },
          }),
        );
        child.emit('close', 0);
      }),
    );

    const model = createAgyCliModel('default');
    const result = await model.generate({
      system: 'Return JSON.',
      messages: [{ role: 'user', content: 'Go' }],
      schema: { type: 'object', properties: { ok: { type: 'boolean' } } },
    });

    const [, args] = spawnMock.mock.calls[0];
    expect(args).not.toContain('--model');
    expect(args).toContain('--json-schema');
    expect(result.text).toBe('{"ok":true,"label":"hi"}');
    expect(result.usage).toEqual({ tokensIn: 100, tokensOut: 20 });
  });

  it('supports stream() yielding generated text and returning TokenUsage', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            status: 'SUCCESS',
            response: 'Streamed agy reply',
            usage: { input_tokens: 50, output_tokens: 10, thinking_tokens: 5 },
          }),
        );
        child.emit('close', 0);
      }),
    );

    const model = createAgyCliModel('gemini-4-carbon-low');
    const gen = model.stream({
      system: 'Sys',
      messages: [{ role: 'user', content: 'Prompt' }],
    });

    const chunks: string[] = [];
    let next = await gen.next();
    while (!next.done) {
      chunks.push(next.value);
      next = await gen.next();
    }

    expect(chunks.join('')).toBe('Streamed agy reply');
    expect(next.value).toEqual({ tokensIn: 50, tokensOut: 15 });
  });

  it('maps ENOENT, auth errors, quota errors, and prefixed error JSON envelopes to ModelUnavailableError', async () => {
    spawnMock.mockImplementationOnce(() => {
      const child = new EventEmitter() as FakeChild;
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = vi.fn();
      queueMicrotask(() => {
        const err = Object.assign(new Error('spawn agy ENOENT'), {
          code: 'ENOENT',
        });
        child.emit('error', err);
      });
      return child;
    });

    const model = createAgyCliModel('gemini-4-carbon-low');
    await expect(
      model.generate({
        system: 'Sys',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toThrowError(ModelUnavailableError);

    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          `error: Error: not authenticated\n${JSON.stringify({
            status: 'ERROR',
            error: 'Error: not logged in, run agy login',
          })}`,
        );
        child.emit('close', 1);
      }),
    );

    await expect(
      model.generate({
        system: 'Sys',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ModelUnavailableError);
      expect((err as Error).message).toContain("Run 'agy login' once");
      return true;
    });

    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            status: 'ERROR',
            error: '429 RESOURCE_EXHAUSTED quota exceeded',
          }),
        );
        child.emit('close', 1);
      }),
    );

    await expect(
      model.generate({
        system: 'Sys',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ModelUnavailableError);
      expect((err as ModelUnavailableError).quotaExhausted).toBe(true);
      expect((err as ModelUnavailableError).status).toBe(429);
      return true;
    });
  });

  it('throws ModelResponseError when CLI returns empty response', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            status: 'SUCCESS',
            response: '   ',
            finished_reason: 'max_tokens',
            usage: { input_tokens: 10, output_tokens: 0, thinking_tokens: 0 },
          }),
        );
        child.emit('close', 0);
      }),
    );

    const model = createAgyCliModel('gemini-4-carbon-low');
    await expect(
      model.generate({
        system: 'Sys',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toThrowError(ModelResponseError);
  });

  it('kills child process and throws AbortError when AbortSignal fires', async () => {
    let spawnedChild: FakeChild | undefined;
    const controller = new AbortController();
    spawnMock.mockImplementationOnce(() => {
      const child = new EventEmitter() as FakeChild;
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = vi.fn().mockImplementation(() => true);
      spawnedChild = child;
      queueMicrotask(() => controller.abort());
      return child;
    });

    const model = createAgyCliModel('gemini-4-carbon-low');
    const promise = model.generate({
      system: 'Sys',
      messages: [{ role: 'user', content: 'Hi' }],
      signal: controller.signal,
    });

    await expect(promise).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).name).toBe('AbortError');
      return true;
    });
    expect(spawnedChild?.kill).toHaveBeenCalledWith('SIGTERM');
  });

  it('preserves TimeoutError when AbortSignal.timeout fires', async () => {
    let spawnedChild: FakeChild | undefined;
    const timeoutController = new AbortController();
    spawnMock.mockImplementationOnce(() => {
      const child = new EventEmitter() as FakeChild;
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = vi.fn().mockImplementation(() => true);
      spawnedChild = child;
      const timeoutErr = new Error('The operation timed out');
      timeoutErr.name = 'TimeoutError';
      queueMicrotask(() => timeoutController.abort(timeoutErr));
      return child;
    });

    const model = createAgyCliModel('gemini-4-carbon-low');
    const promise = model.generate({
      system: 'Sys',
      messages: [{ role: 'user', content: 'Hi' }],
      signal: timeoutController.signal,
    });

    await expect(promise).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).name).toBe('TimeoutError');
      return true;
    });
    expect(spawnedChild?.kill).toHaveBeenCalledWith('SIGTERM');
  });
});
