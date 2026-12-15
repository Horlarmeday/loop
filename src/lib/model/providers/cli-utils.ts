import { ModelUnavailableError, type ChatMessage } from '../types';

export interface SpawnCliOptions {
  command: string;
  args: string[];
  stdin: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  provider: string;
  model: string;
}

export interface SpawnCliResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
}

function createAbortError(signal?: AbortSignal): Error {
  if (
    signal?.reason instanceof Error &&
    (signal.reason.name === 'AbortError' ||
      signal.reason.name === 'TimeoutError')
  ) {
    return signal.reason;
  }
  const err = new Error('CLI invocation aborted');
  err.name = 'AbortError';
  return err;
}

/**
 * Formats system instructions (optional), multi-turn conversation history, and
 * optional JSON schema constraints into a single prompt payload for CLI stdin.
 */
export function formatMessagesForCli(
  messages: ChatMessage[],
  opts?: {
    system?: string;
    includeSystem?: boolean;
    schema?: object;
  },
): string {
  const parts: string[] = [];

  if (opts?.includeSystem && opts.system && opts.system.trim().length > 0) {
    parts.push(`<system_instructions>\n${opts.system}\n</system_instructions>`);
  }

  if (messages.length === 1 && messages[0].role === 'user') {
    parts.push(messages[0].content);
  } else if (messages.length > 0) {
    const dialogue = messages
      .map((m) => {
        const speaker = m.role === 'assistant' ? 'Assistant' : 'User';
        return `[${speaker}]: ${m.content}`;
      })
      .join('\n\n');
    parts.push(dialogue);
  }

  if (opts?.schema) {
    parts.push(
      `Respond ONLY with valid JSON conforming to this JSON Schema:\n${JSON.stringify(opts.schema)}`,
    );
  }

  return parts.join('\n\n');
}

/**
 * Returns a shallow copy of `env` with the listed keys removed so CLI binaries
 * authenticate via their subscription login rather than unfunded API keys.
 */
export function stripEnvKeys(
  env: NodeJS.ProcessEnv,
  keys: readonly string[],
): NodeJS.ProcessEnv {
  const next: NodeJS.ProcessEnv = { ...env };
  for (const key of keys) {
    delete next[key];
  }
  return next;
}

/**
 * Spawns a CLI process safely (`shell: false`, isolated `cwd`), delivers prompt
 * input via stdin, and maps missing binaries / aborts consistently.
 */
export async function spawnCli(opts: SpawnCliOptions): Promise<SpawnCliResult> {
  if (typeof window !== 'undefined') {
    throw new ModelUnavailableError(
      `${opts.provider}/${opts.model}: CLI providers cannot run in a browser`,
      {
        provider: opts.provider,
        model: opts.model,
      },
    );
  }

  if (opts.signal?.aborted) {
    throw createAbortError(opts.signal);
  }

  const [{ spawn }, os] = await Promise.all([
    import(/* webpackIgnore: true */ 'node:child_process'),
    import(/* webpackIgnore: true */ 'node:os'),
  ]);

  if (opts.signal?.aborted) {
    throw createAbortError(opts.signal);
  }

  return new Promise<SpawnCliResult>((resolve, reject) => {
    const child = spawn(opts.command, opts.args, {
      shell: false,
      cwd: opts.cwd ?? os.tmpdir(),
      env: opts.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;
    let killTimer: NodeJS.Timeout | undefined;

    const cleanup = () => {
      if (killTimer) {
        clearTimeout(killTimer);
        killTimer = undefined;
      }
      opts.signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      child.kill('SIGTERM');
      killTimer = setTimeout(() => {
        child.kill('SIGKILL');
      }, 2000);
      killTimer.unref();
      cleanup();
      reject(createAbortError(opts.signal));
    };

    opts.signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdoutChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });

    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderrChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      cleanup();
      const message =
        err.code === 'ENOENT'
          ? `${opts.provider}/${opts.model}: CLI binary "${opts.command}" not found on PATH`
          : `${opts.provider}/${opts.model}: failed to launch CLI "${opts.command}": ${err.message}`;
      reject(
        new ModelUnavailableError(message, {
          provider: opts.provider,
          model: opts.model,
        }),
      );
    });

    child.on('close', (exitCode) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        exitCode,
      });
    });

    child.stdin?.on('error', () => {
      // Ignore EPIPE when child exits before consuming stdin; close handler reports exit status.
    });
    child.stdin?.end(opts.stdin, 'utf8');
  });
}
