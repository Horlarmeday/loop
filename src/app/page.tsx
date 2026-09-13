'use client';

import { useState } from 'react';
import type { SessionLength, SessionStyle } from '@/lib/session/types';

interface SessionResponse {
  sessionId: string;
  status: string;
  config: {
    topic: string;
    style: SessionStyle;
    length: SessionLength;
    difficulty: number;
    practice: boolean;
  };
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  question: {
    id: string;
    conceptId: string;
    content: string;
  };
}

interface DialogueItem {
  id: string;
  role: 'ASSISTANT' | 'USER';
  content: string;
  conceptId?: string | null;
}

interface AnswerResponse {
  messageId: string;
  sessionId: string;
  role: string;
  content: string;
  phase: string;
  isCompleted: boolean;
  tokensIn?: number;
  tokensOut?: number;
  costUsd?: number;
  interviewerMessage?: {
    id: string;
    role: string;
    content: string;
    conceptId: string | null;
    tokensIn?: number | null;
    tokensOut?: number | null;
  } | null;
}

export default function Home() {
  const [verifyResult, setVerifyResult] = useState('');
  const [verifyPending, setVerifyPending] = useState(false);

  // Issue 4 & 5 state
  const [topic, setTopic] = useState('system-design');
  const [style, setStyle] = useState<SessionStyle>('startup');
  const [length, setLength] = useState<SessionLength>('standard');
  const [sessionPending, setSessionPending] = useState(false);
  const [sessionData, setSessionData] = useState<SessionResponse | null>(null);
  const [sessionError, setSessionError] = useState('');

  // Dialogue & machine state
  const [dialogue, setDialogue] = useState<DialogueItem[]>([]);
  const [phase, setPhase] = useState('ASKING');
  const [isCompleted, setIsCompleted] = useState(false);

  // Answer state
  const [answerContent, setAnswerContent] = useState('');
  const [answerPending, setAnswerPending] = useState(false);
  const [answerError, setAnswerError] = useState('');

  async function runVerify() {
    setVerifyPending(true);
    setVerifyResult('');
    try {
      const response = await fetch('/api/verify', { method: 'POST' });
      setVerifyResult(JSON.stringify(await response.json(), null, 2));
    } catch (error) {
      setVerifyResult(String(error));
    } finally {
      setVerifyPending(false);
    }
  }

  async function startInterview() {
    setSessionPending(true);
    setSessionError('');
    setSessionData(null);
    setDialogue([]);
    setPhase('ASKING');
    setIsCompleted(false);
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, style, length }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create session');
      }
      setSessionData(data);
      setDialogue([
        {
          id: 'init-msg',
          role: 'ASSISTANT',
          content: data.question.content,
          conceptId: data.question.conceptId,
        },
      ]);
      setPhase('ASKING');
      setIsCompleted(false);
    } catch (err: unknown) {
      setSessionError(err instanceof Error ? err.message : String(err));
    } finally {
      setSessionPending(false);
    }
  }

  async function submitAnswer() {
    if (!sessionData?.sessionId || !answerContent.trim() || isCompleted) return;
    setAnswerPending(true);
    setAnswerError('');
    try {
      const res = await fetch(
        `/api/sessions/${sessionData.sessionId}/messages`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: answerContent }),
        },
      );
      const data: AnswerResponse = await res.json();
      if (!res.ok) {
        throw new Error(
          (data as unknown as { error?: string }).error ||
            'Failed to submit answer',
        );
      }

      const updatedDialogue: DialogueItem[] = [
        ...dialogue,
        {
          id: data.messageId,
          role: 'USER',
          content: data.content,
        },
      ];

      if (data.interviewerMessage) {
        updatedDialogue.push({
          id: data.interviewerMessage.id,
          role: 'ASSISTANT',
          content: data.interviewerMessage.content,
          conceptId: data.interviewerMessage.conceptId,
        });
      }

      setDialogue(updatedDialogue);
      setPhase(data.phase);
      setIsCompleted(data.isCompleted);
      setAnswerContent('');

      if (data.tokensIn !== undefined && data.costUsd !== undefined) {
        setSessionData((prev) =>
          prev
            ? {
                ...prev,
                tokensIn: data.tokensIn!,
                tokensOut: data.tokensOut ?? prev.tokensOut,
                costUsd: data.costUsd!,
              }
            : prev,
        );
      } else if (
        data.interviewerMessage?.tokensIn ||
        data.interviewerMessage?.tokensOut
      ) {
        setSessionData((prev) =>
          prev
            ? {
                ...prev,
                tokensIn:
                  prev.tokensIn + (data.interviewerMessage?.tokensIn || 0),
                tokensOut:
                  prev.tokensOut + (data.interviewerMessage?.tokensOut || 0),
              }
            : prev,
        );
      }
    } catch (err: unknown) {
      setAnswerError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnswerPending(false);
    }
  }

  return (
    <main className="max-w-4xl mx-auto p-6 space-y-10">
      <div>
        <h1 className="text-text-primary text-2xl font-semibold">
          Loop — Interview Coach
        </h1>
        <div
          id="token-probe"
          className="bg-background-raised border-border-strong text-text-secondary rounded-panel font-mono mt-4 border p-3"
        >
          token probe
        </div>
      </div>

      {/* Walking skeleton section */}
      <section className="bg-background-raised border-border-subtle rounded-panel border p-5 space-y-3">
        <h2 className="text-text-primary text-lg font-medium">
          Walking Skeleton (Issue #1)
        </h2>
        <button
          type="button"
          onClick={runVerify}
          disabled={verifyPending}
          className="bg-accent text-background-sunken rounded px-3 py-2 font-semibold disabled:opacity-60"
        >
          {verifyPending ? 'Running…' : 'Run verify turn'}
        </button>
        {verifyResult && (
          <pre className="text-text-secondary font-mono text-sm mt-3 whitespace-pre-wrap">
            {verifyResult}
          </pre>
        )}
      </section>

      {/* Issue 4: Session + One interviewer turn */}
      <section className="bg-background-raised border-border-subtle rounded-panel border p-5 space-y-4">
        <div>
          <h2 className="text-text-primary text-lg font-medium">
            Interview Session (Issue #4)
          </h2>
          <p className="text-text-muted text-sm mt-1">
            Configure topic, style, and length. Difficulty is system-owned
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-text-secondary block text-xs font-semibold uppercase tracking-wider mb-1">
              Topic
            </label>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="bg-background-sunken border-border-subtle text-text-primary rounded w-full border p-2 text-sm"
            >
              <option value="system-design">System Design</option>
              <option value="frontend-internals">Frontend Internals</option>
              <option value="postgres">Postgres</option>
              <option value="behavioral">Behavioral</option>
              <option value="backend-rest-apis">Backend & REST APIs</option>
              <option value="nodejs">Node.js</option>
            </select>
          </div>

          <div>
            <label className="text-text-secondary block text-xs font-semibold uppercase tracking-wider mb-1">
              Style
            </label>
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value as SessionStyle)}
              className="bg-background-sunken border-border-subtle text-text-primary rounded w-full border p-2 text-sm"
            >
              <option value="startup">Startup (pragmatic, tradeoffs)</option>
              <option value="big tech">Big Tech (scale, depth)</option>
              <option value="tough">Tough (challenges claims)</option>
            </select>
          </div>

          <div>
            <label className="text-text-secondary block text-xs font-semibold uppercase tracking-wider mb-1">
              Length
            </label>
            <select
              value={length}
              onChange={(e) => setLength(e.target.value as SessionLength)}
              className="bg-background-sunken border-border-subtle text-text-primary rounded w-full border p-2 text-sm"
            >
              <option value="quick">Quick (3–4 questions)</option>
              <option value="standard">Standard (5–7 questions)</option>
              <option value="deep">Deep (8+ questions)</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={startInterview}
          disabled={sessionPending}
          className="bg-accent text-background-sunken rounded px-4 py-2 font-semibold disabled:opacity-60"
        >
          {sessionPending ? 'Starting session…' : 'Start interview session'}
        </button>

        {sessionError && (
          <div className="text-series-3 text-sm bg-series-3/10 border-series-3/20 rounded border p-3">
            {sessionError}
          </div>
        )}

        {sessionData && (
          <div className="space-y-4 pt-2 border-t border-border-subtle">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
              <div className="bg-background-sunken p-2 rounded">
                <span className="text-text-muted block">Session ID:</span>
                <span className="text-text-primary font-bold">
                  {sessionData.sessionId}
                </span>
              </div>
              <div className="bg-background-sunken p-2 rounded">
                <span className="text-text-muted block">Difficulty:</span>
                <span className="text-text-primary">
                  {sessionData.config.difficulty}/5 (System-owned)
                </span>
              </div>
              <div className="bg-background-sunken p-2 rounded">
                <span className="text-text-muted block">Tokens In/Out:</span>
                <span className="text-text-primary">
                  {sessionData.tokensIn} / {sessionData.tokensOut}
                </span>
              </div>
              <div className="bg-background-sunken p-2 rounded">
                <span className="text-text-muted block">Estimated Cost:</span>
                <span className="text-text-primary">
                  ${Number(sessionData.costUsd || 0).toFixed(6)}
                </span>
              </div>
            </div>

            {/* Dialogue stream */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-text-muted font-mono">
                <span>DIALOGUE ({dialogue.length} turns)</span>
                <span className="text-accent font-semibold uppercase">
                  Phase: {phase}
                </span>
              </div>

              <div className="space-y-3">
                {dialogue.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className={`rounded p-4 border space-y-1.5 ${
                      item.role === 'ASSISTANT'
                        ? 'bg-background-sunken border-border-subtle'
                        : 'bg-background-base border-border-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-text-muted font-mono">
                      <span>
                        {item.role === 'ASSISTANT'
                          ? 'INTERVIEWER'
                          : 'CANDIDATE'}
                      </span>
                      {item.conceptId && (
                        <span className="bg-accent/15 text-accent px-2 py-0.5 rounded">
                          Concept: {item.conceptId}
                        </span>
                      )}
                    </div>
                    <p className="text-text-primary text-sm whitespace-pre-wrap">
                      {item.content}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Completion banner or candidate answer input */}
            {isCompleted ? (
              <div className="bg-accent/10 border border-accent/30 rounded p-4 text-center space-y-1">
                <span className="text-accent font-semibold block text-sm">
                  Interview session concluded
                </span>
                <p className="text-text-muted text-xs font-mono">
                  State: {phase} · Ready for evaluation
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-text-secondary block text-xs font-semibold uppercase tracking-wider">
                  Candidate Answer
                </label>
                <textarea
                  value={answerContent}
                  onChange={(e) => setAnswerContent(e.target.value)}
                  placeholder="Articulate your answer here, naming tradeoffs and failure modes..."
                  rows={3}
                  className="bg-background-sunken border-border-subtle text-text-primary rounded w-full border p-2 text-sm"
                />
                <button
                  type="button"
                  onClick={submitAnswer}
                  disabled={answerPending || !answerContent.trim()}
                  className="bg-accent text-background-sunken rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-60"
                >
                  {answerPending ? 'Submitting…' : 'Submit answer'}
                </button>

                {answerError && (
                  <div className="text-series-3 text-xs bg-series-3/10 border-series-3/20 rounded border p-2">
                    {answerError}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
