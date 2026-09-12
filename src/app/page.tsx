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
    <main style={{ padding: 24, fontFamily: 'monospace' }}>
      <h1>Loop — walking skeleton</h1>
      <button type="button" onClick={run} disabled={pending}>
        {pending ? 'Running…' : 'Run interviewer turn'}
      </button>
      {result ? (
        <pre style={{ whiteSpace: 'pre-wrap', marginTop: 16 }}>{result}</pre>
      ) : null}
    </main>
  );
}
