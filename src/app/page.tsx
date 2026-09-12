'use client';

import { useState } from 'react';

export default function Home() {
  const [result, setResult] = useState('');
  const [pending, setPending] = useState(false);

  async function run() {
    setPending(true);
    setResult('');
    try {
      const response = await fetch('/api/verify', { method: 'POST' });
      setResult(JSON.stringify(await response.json(), null, 2));
    } catch (error) {
      setResult(String(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="p-6">
      <h1 className="text-text-primary text-xl font-semibold">
        Loop — walking skeleton
      </h1>
      <div
        id="token-probe"
        className="bg-background-raised border-border-strong text-text-secondary rounded-panel font-mono mt-4 border p-3"
      >
        token probe
      </div>
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="bg-accent text-background-sunken rounded mt-4 px-3 py-2 font-semibold disabled:opacity-60"
      >
        {pending ? 'Running…' : 'Run interviewer turn'}
      </button>
      {result ? (
        <pre className="text-text-secondary font-mono mt-4 whitespace-pre-wrap">
          {result}
        </pre>
      ) : null}
    </main>
  );
}
