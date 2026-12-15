import { EventEmitter } from 'node:events';
import os from 'node:os';
import { PassThrough } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelResponseError, ModelUnavailableError } from '../types';

const spawnMock = vi.fn();

vi.mock('node:child_process', () => ({
  spawn: spawnMock,
}));

const { createClaudeCliModel } = await import('./claude-cli');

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

describe('createClaudeCliModel (Tier-1 contract tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('invokes claude CLI in tmpdir without ANTHROPIC_API_KEY and extracts text + usage', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-unfunded');

    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            is_error: false,
            stop_reason: 'end_turn',
            result: 'Hello from Claude CLI',
            usage: {
              input_tokens: 10,
              cache_creation_input_tokens: 100,
              cache_read_input_tokens: 50,
              output_tokens: 25,
            },
          }),
        );
        child.emit('close', 0);
      }),
    );

    const model = createClaudeCliModel('opus');
    const result = await model.generate({
      system: 'Be concise.',
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello' },
        { role: 'user', content: 'Explain caches.' },
      ],
      schema: { type: 'object', properties: { ok: { type: 'boolean' } } },
    });

    expect(model.provider).toBe('claude-cli');
    expect(model.model).toBe('opus');
    expect(result.text).toBe('Hello from Claude CLI');
    expect(result.usage).toEqual({ tokensIn: 160, tokensOut: 25 });

    expect(spawnMock).toHaveBeenCalledTimes(1);
    const [cmd, args, options] = spawnMock.mock.calls[0];
    expect(cmd).toBe('claude');
    expect(args).toEqual(
      expect.arrayContaining([
        '-p',
        '--output-format',
        'json',
        '--no-session-persistence',
        '--tools',
        '',
        '--disable-slash-commands',
        '--strict-mcp-config',
        '--system-prompt',
        'Be concise.',
        '--model',
        'opus',
        '--json-schema',
      ]),
    );
    expect(options.shell).toBe(false);
    expect(options.cwd).toBe(os.tmpdir());
    expect(options.env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it('falls back to structured_output when result string is empty', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            is_error: false,
            result: '',
            structured_output: { overall: 8 },
            usage: { input_tokens: 5, output_tokens: 12 },
          }),
        );
        child.emit('close', 0);
      }),
    );

    const model = createClaudeCliModel('sonnet');
    const result = await model.generate({
      system: 'Return JSON.',
      messages: [{ role: 'user', content: 'Evaluate' }],
    });

    expect(result.text).toBe('{"overall":8}');
    expect(result.usage).toEqual({ tokensIn: 5, tokensOut: 12 });
  });

  it('supports stream() yielding generated text and returning usage', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            is_error: false,
            result: 'Streamed reply',
            usage: { input_tokens: 12, output_tokens: 4 },
          }),
        );
        child.emit('close', 0);
      }),
    );

    const model = createClaudeCliModel('opus');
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

    expect(chunks.join('')).toBe('Streamed reply');
    expect(next.value).toEqual({ tokensIn: 12, tokensOut: 4 });
  });

  it('maps ENOENT, auth errors, and rate-limit errors to ModelUnavailableError', async () => {
    spawnMock.mockImplementationOnce(() => {
      const child = new EventEmitter() as FakeChild;
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = vi.fn();
      queueMicrotask(() => {
        const err = Object.assign(new Error('spawn claude ENOENT'), {
          code: 'ENOENT',
        });
        child.emit('error', err);
      });
      return child;
    });

    const model = createClaudeCliModel('opus');
    await expect(
      model.generate({
        system: 'Sys',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toThrowError(ModelUnavailableError);

    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            is_error: true,
            result: 'Not logged in. Please login first.',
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
      expect((err as Error).message).toContain("Run 'claude' once");
      return true;
    });

    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            is_error: true,
            api_error_status: 429,
            result: 'Rate limit exceeded',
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
      return true;
    });
  });

  it('throws ModelResponseError when CLI returns empty result', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          JSON.stringify({
            is_error: false,
            stop_reason: 'max_tokens',
            result: '   ',
            usage: { input_tokens: 10, output_tokens: 0 },
          }),
        );
        child.emit('close', 0);
      }),
    );

    const model = createClaudeCliModel('opus');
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

    const model = createClaudeCliModel('opus');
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
});
