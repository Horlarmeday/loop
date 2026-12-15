import { EventEmitter } from 'node:events';
import os from 'node:os';
import { PassThrough } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelResponseError, ModelUnavailableError } from '../types';

const spawnMock = vi.fn();

vi.mock('node:child_process', () => ({
  spawn: spawnMock,
}));

const { createGeminiCliModel } = await import('./gemini-cli');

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

describe('createGeminiCliModel (Tier-1 contract tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('spawns gemini CLI in tmpdir, strips API keys, enables GCA OAuth, and embeds system+schema in stdin', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'free-tier-key');
    vi.stubEnv('GOOGLE_API_KEY', 'other-key');

    let capturedStdin = '';
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child, stdinText) => {
        capturedStdin = stdinText;
        child.stdout.write('Hello from Gemini AI Pro\n');
        child.emit('close', 0);
      }),
    );

    const model = createGeminiCliModel('gemini-2.5-pro');
    const result = await model.generate({
      system: 'You are an interviewer.',
      messages: [
        { role: 'user', content: 'Ready.' },
        { role: 'assistant', content: 'Explain B-trees.' },
        { role: 'user', content: 'Balanced search trees.' },
      ],
      schema: { type: 'object', properties: { reply: { type: 'string' } } },
    });

    expect(model.provider).toBe('gemini-cli');
    expect(model.model).toBe('gemini-2.5-pro');
    expect(result.text).toBe('Hello from Gemini AI Pro');
    expect(result.usage).toBeNull();

    const [cmd, args, options] = spawnMock.mock.calls[0];
    expect(cmd).toBe('gemini');
    expect(args).toEqual(['-p', '', '-m', 'gemini-2.5-pro']);
    expect(options.shell).toBe(false);
    expect(options.cwd).toBe(os.tmpdir());
    expect(options.env.GEMINI_API_KEY).toBeUndefined();
    expect(options.env.GOOGLE_API_KEY).toBeUndefined();
    expect(options.env.GOOGLE_GENAI_USE_GCA).toBe('true');

    expect(capturedStdin).toContain('<system_instructions>');
    expect(capturedStdin).toContain('You are an interviewer.');
    expect(capturedStdin).toContain('[Assistant]: Explain B-trees.');
    expect(capturedStdin).toContain('JSON Schema');
  });

  it('omits -m flag when model is "default" and supports stream()', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write('Streamed Gemini CLI output');
        child.emit('close', 0);
      }),
    );

    const model = createGeminiCliModel('default');
    const gen = model.stream({
      system: 'Sys',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    const chunks: string[] = [];
    let next = await gen.next();
    while (!next.done) {
      chunks.push(next.value);
      next = await gen.next();
    }

    expect(chunks.join('')).toBe('Streamed Gemini CLI output');
    expect(next.value).toBeNull();
    expect(spawnMock.mock.calls[0][1]).toEqual(['-p', '']);
  });

  it('maps missing OAuth auth to an actionable ModelUnavailableError', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write(
          'Please set an Auth method in your ~/.gemini/settings.json',
        );
        child.emit('close', 1);
      }),
    );

    const model = createGeminiCliModel('default');
    await expect(
      model.generate({
        system: 'Sys',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ModelUnavailableError);
      expect((err as Error).message).toContain("Run 'gemini' once");
      return true;
    });
  });

  it('surfaces GOOGLE_CLOUD_PROJECT requirement instead of misreporting auth failure', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stderr.write(
          'Loaded cached credentials.\nError: This account requires setting the GOOGLE_CLOUD_PROJECT env var. See https://goo.gle/gemini-cli-auth-docs#workspace-gca',
        );
        child.emit('close', 1);
      }),
    );

    const model = createGeminiCliModel('default');
    await expect(
      model.generate({
        system: 'Sys',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ModelUnavailableError);
      expect((err as Error).message).toContain('GOOGLE_CLOUD_PROJECT');
      expect((err as Error).message).not.toContain('not authenticated');
      return true;
    });
  });

  it('maps 429 RESOURCE_EXHAUSTED to ModelUnavailableError with quotaExhausted and retryAfterSeconds', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stderr.write(
          '429 RESOURCE_EXHAUSTED {"retryDelay": "42s"} quota exceeded',
        );
        child.emit('close', 1);
      }),
    );

    const model = createGeminiCliModel('gemini-2.5-pro');
    await expect(
      model.generate({
        system: 'Sys',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ModelUnavailableError);
      const uErr = err as ModelUnavailableError;
      expect(uErr.quotaExhausted).toBe(true);
      expect(uErr.status).toBe(429);
      expect(uErr.retryAfterSeconds).toBe(42);
      return true;
    });
  });

  it('throws ModelResponseError when stdout is empty', async () => {
    spawnMock.mockImplementationOnce(() =>
      makeFakeChild((child) => {
        child.stdout.write('   \n');
        child.emit('close', 0);
      }),
    );

    const model = createGeminiCliModel('default');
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

    const model = createGeminiCliModel('default');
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
