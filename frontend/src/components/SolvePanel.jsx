import { useEffect, useRef, useState } from 'react';
import { backendApi } from '../api.js';

const FINAL = ['review', 'done', 'escalated', 'failed', 'cancelled'];
const POLL_MS = 3000;

/** @param {string} chatId */
function jobKey(chatId) {
  return `patchpilot:job:${chatId}`;
}

/**
 * "Solve it" for a chat whose Explain is ready: starts the backend job (Graph 2), polls its
 * status, shows the diff + test results, and lets the human approve and download the patch.
 * Nothing leaves the backend before the Approve click.
 *
 * @param {{ chatId: string | null, explainStatus: string }} props
 */
export default function SolvePanel({ chatId, explainStatus }) {
  /** @type {[any, any]} */
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** @type {import('react').MutableRefObject<ReturnType<typeof setInterval> | undefined>} */
  const timer = useRef(undefined);

  // Resume a job started earlier in this tab (page refresh).
  useEffect(() => {
    setJob(null);
    setError('');
    if (!chatId) return;
    try {
      const saved = sessionStorage.getItem(jobKey(chatId));
      if (saved) setJob({ job_id: saved, status: 'running', counters: {} });
    } catch {
      /* Storage optional */
    }
  }, [chatId]);

  // Poll the job until it reaches a final state.
  useEffect(() => {
    const id = job?.job_id;
    if (!id || FINAL.includes(job.status)) return undefined;
    let active = true;
    const refresh = async () => {
      try {
        const view = await backendApi.getJob(id);
        if (active) setJob(view);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Status request failed');
      }
    };
    refresh();
    timer.current = setInterval(refresh, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer.current);
    };
  }, [job?.job_id, job?.status]);

  if (!backendApi.isConfigured() || !chatId) return null;

  async function solve() {
    if (!chatId) return;
    setBusy(true);
    setError('');
    try {
      const view = await backendApi.solve(chatId);
      try {
        sessionStorage.setItem(jobKey(chatId), view.job_id);
      } catch {
        /* Storage optional */
      }
      setJob(view);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Solve request failed');
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    setBusy(true);
    setError('');
    try {
      setJob(await backendApi.approveJob(job.job_id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approve failed');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    try {
      setJob(await backendApi.cancelJob(job.job_id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancel failed');
    }
  }

  const status = job?.status || '';
  const counters = job?.counters || {};
  const solveAgain = ['escalated', 'failed', 'cancelled'];
  const canSolve =
    (explainStatus === 'ready' || solveAgain.includes(explainStatus)) && (!job || solveAgain.includes(status));

  return (
    <section className="pp-bento-card rounded-2xl border p-md flex flex-col gap-sm shrink-0" data-testid="solve-panel">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div>
          <h3 className="font-display text-headline-sm text-dark-on-surface">Solve it</h3>
          <p className="font-mono text-mono-xs text-dark-on-surface-variant">
            {!job && explainStatus !== 'ready' && 'Run Explain first. Solve starts when the analysis is ready.'}
            {!job && explainStatus === 'ready' && 'Tester writes a failing test, Coder patches, tests rerun in a fresh sandbox.'}
            {job && (
              <>
                Status: <span className="text-dark-primary">{status || 'starting'}</span>
                {' · '}coder runs {counters.coder_runs ?? 0} · patch retries {counters.patch_retries ?? 0} · full loops{' '}
                {counters.full_loops ?? 0} · repro retries {counters.repro_retries ?? 0}
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-xs">
          {canSolve && (
            <button
              type="button"
              onClick={solve}
              disabled={busy}
              className="h-8 px-md rounded-xl bg-dark-primary text-dark-on-primary font-label text-label-md disabled:opacity-50"
            >
              {busy ? 'Starting…' : job ? 'Solve again' : 'Solve it'}
            </button>
          )}
          {status === 'running' && (
            <button
              type="button"
              onClick={cancel}
              className="h-8 px-md rounded-xl bg-white/[0.06] border border-white/[0.12] font-label text-label-md text-dark-on-surface"
            >
              Cancel
            </button>
          )}
          {status === 'review' && (
            <button
              type="button"
              onClick={approve}
              disabled={busy}
              className="h-8 px-md rounded-xl bg-dark-primary text-dark-on-primary font-label text-label-md disabled:opacity-50"
            >
              {busy ? 'Approving…' : 'Approve patch'}
            </button>
          )}
          {status === 'done' && (
            <a
              href={backendApi.patchUrl(job.job_id)}
              className="h-8 px-md rounded-xl bg-dark-primary text-dark-on-primary font-label text-label-md inline-flex items-center"
            >
              Download patch
            </a>
          )}
        </div>
      </div>

      {status === 'running' && (
        <p className="font-mono text-mono-xs text-dark-on-surface-variant">
          Working in the background (usually 2–10 minutes). You can keep chatting meanwhile.
        </p>
      )}
      {error && <p className="font-mono text-mono-xs text-red-400">{error}</p>}
      {status === 'escalated' && (
        <div className="p-sm rounded-xl bg-amber-500/10 border border-amber-500/30">
          <p className="font-label text-label-md text-amber-300">Escalated: no patch passed every safety check.</p>
          <pre className="font-mono text-mono-xs text-dark-on-surface-variant whitespace-pre-wrap max-h-40 overflow-y-auto pp-scrollbar">
            {job.escalation_reason}
          </pre>
        </div>
      )}
      {job?.test_output && <p className="font-mono text-mono-xs text-dark-on-surface">{job.test_output}</p>}
      {job?.review_notes && (
        <p className="font-body text-body-md text-dark-on-surface-variant whitespace-pre-wrap">{job.review_notes}</p>
      )}
      {job?.patch_diff && ['review', 'done'].includes(status) && (
        <pre
          className="p-sm rounded-xl bg-black/50 border border-white/[0.07] font-mono text-mono-xs overflow-x-auto max-h-72 overflow-y-auto pp-scrollbar"
          data-testid="patch-diff"
        >
          {job.patch_diff.split('\n').map((line, i) => (
            <div
              key={i}
              className={
                line.startsWith('+') && !line.startsWith('+++')
                  ? 'text-emerald-400'
                  : line.startsWith('-') && !line.startsWith('---')
                    ? 'text-red-400'
                    : 'text-dark-on-surface-variant'
              }
            >
              {line || ' '}
            </div>
          ))}
        </pre>
      )}
      {job?.repro_test_path && (
        <p className="font-mono text-mono-xs text-dark-on-surface-variant">
          Locked repro test: {job.repro_test_path} (not part of the patch)
        </p>
      )}
    </section>
  );
}
