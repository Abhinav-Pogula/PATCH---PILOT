import { useEffect, useRef, useState } from 'react';
import { backendApi, practiceLocalPath, isPracticeRepo, loadIssueDetail } from '../api.js';
import ChatThread from '../components/ChatThread.jsx';
import MarkdownText from '../components/MarkdownText.jsx';
import SolvePanel from '../components/SolvePanel.jsx';
import { pageHref } from '../navigation.js';

/**
 * @param {{
 *   repo: string,
 *   bundle: any,
 *   initialIssueNumber?: string,
 *   onSelectIssue?: (num: number) => void
 * }} props
 */
export default function ReviewPage({ repo, bundle, initialIssueNumber = '', onSelectIssue = undefined }) {
  /** @type {any[]} */
  const issues = bundle.issues || [];
  const activeNumber = Number(initialIssueNumber) || issues[0]?.number || 1;
  const baseIssue = issues.find((i) => Number(i.number) === activeNumber) || issues[0] || null;

  const [query, setQuery] = useState('');
  const [labelFilter, setLabelFilter] = useState('all');
  /** @type {[any[] | null, any]} */
  const [remoteFilteredIssues, setRemoteFilteredIssues] = useState(null);
  /** @type {[{ key: string, detail: any } | null, any]} */
  const [loadedIssue, setLoadedIssue] = useState(null);
  const loadingIssue = Boolean(repo) && loadedIssue?.key !== `${repo}#${activeNumber}`;
  const issueDetail = loadedIssue?.key === `${repo}#${activeNumber}` ? loadedIssue.detail : baseIssue;

  const storageChatKey = `patchpilot:chat:${repo}#${activeNumber}`;
  const storageDraftKey = `patchpilot:review:${repo}#${activeNumber}`;

  const [chatState, setChatState] = useState(() => {
    /** @type {{ chatId: string | null, status: string, hypothesis: string, confidence: number, plan: string[], constraints: string[], codeBlocks: any[], messages: any[], events: any[] }} */
    const fallback = {
      chatId: null,
      status: 'idle',
      hypothesis: baseIssue?.rootCause || '',
      confidence: baseIssue?.confidence || 0.85,
      plan: baseIssue?.plan || [],
      constraints: [],
      codeBlocks: [],
      messages: baseIssue
        ? [
            {
              role: 'assistant',
              content: `Ready to review **#${baseIssue.number} ${baseIssue.title}**. Click **Run Explain Analysis** to inspect the root cause, evidence, and solution plan, or ask a question below.`,
            },
          ]
        : [],
      events: [],
    };
    try {
      const saved = sessionStorage.getItem(storageChatKey);
      return saved ? { ...fallback, ...JSON.parse(saved) } : fallback;
    } catch {
      return fallback;
    }
  });

  const [question, setQuestion] = useState('');
  const [draft, setDraft] = useState(() => {
    try {
      return sessionStorage.getItem(storageDraftKey) || '';
    } catch {
      return '';
    }
  });
  const [draftStatus, setDraftStatus] = useState('');

  useEffect(() => {
    let mounted = true;
    const key = `${repo}#${activeNumber}`;
    loadIssueDetail(repo, activeNumber, bundle).then((detail) => {
      if (mounted) setLoadedIssue({ key, detail: detail || baseIssue });
    });
    return () => {
      mounted = false;
    };
  }, [repo, activeNumber, bundle, baseIssue]);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageChatKey, JSON.stringify(chatState));
    } catch {
      /* Storage optional */
    }
  }, [storageChatKey, chatState]);

  const lastEventIdRef = useRef(0);
  useEffect(() => {
    const events = chatState.events || [];
    lastEventIdRef.current = events.length ? Number(events[events.length - 1].id || 0) : 0;
  }, [chatState.events]);

  // Poll GET /api/chat/{chat_id} and /events while preparing (and resume on refresh)
  useEffect(() => {
    const cid = chatState.chatId;
    if (!backendApi.isConfigured() || !cid) return undefined;
    let active = true;

    const refresh = async () => {
      try {
        const [view, newEvents] = await Promise.all([
          backendApi.getChat(cid),
          backendApi.getEvents(cid, lastEventIdRef.current).catch(() => []),
        ]);
        if (!active) return;
        const incoming = Array.isArray(newEvents) ? newEvents : [];
        if (incoming.length) {
          lastEventIdRef.current = Number(incoming[incoming.length - 1].id || lastEventIdRef.current);
        }
        setChatState((prev) => ({
          ...prev,
          status: view.status || prev.status,
          hypothesis: view.hypothesis || prev.hypothesis,
          confidence: view.confidence ?? prev.confidence,
          plan: view.plan?.length ? view.plan : prev.plan,
          constraints: view.plan_constraints?.length ? view.plan_constraints : prev.constraints,
          codeBlocks: view.code_blocks || prev.codeBlocks || [],
          messages: view.messages?.length ? view.messages : prev.messages,
          events: incoming.length ? [...(prev.events || []), ...incoming] : prev.events,
        }));
      } catch {
        /* Keep last known state on transient poll error */
      }
    };

    refresh();
    // Keep polling so live Solve progress lines appear in the chat (faster while preparing).
    const timer = setInterval(refresh, chatState.status === 'preparing' ? 1300 : 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [chatState.chatId, chatState.status]);

  // Query GET /api/repo/issues?url=...&filter=... when backend is configured
  useEffect(() => {
    if (!backendApi.isConfigured() || isPracticeRepo(repo)) return undefined;
    let active = true;
    backendApi
      .getIssues(bundle.url, labelFilter)
      .then((list) => {
        if (active && Array.isArray(list)) setRemoteFilteredIssues(list);
      })
      .catch(() => {
        if (active) setRemoteFilteredIssues(null);
      });
    return () => {
      active = false;
    };
  }, [bundle.url, labelFilter, repo]);

  /** @param {string} val */
  function updateDraft(val) {
    setDraft(val);
    try {
      sessionStorage.setItem(storageDraftKey, val);
      setDraftStatus(val ? 'Draft saved in this tab.' : 'Draft cleared.');
    } catch {
      setDraftStatus('Storage unavailable. Copy your notes before leaving.');
    }
  }

  async function runExplain() {
    if (backendApi.isConfigured()) {
      setChatState((prev) => ({ ...prev, status: 'preparing' }));
      try {
        const started = await backendApi.startChat(
          isPracticeRepo(repo)
            ? { localPath: practiceLocalPath(repo) }
            : { repoUrl: bundle.url, issueNumber: activeNumber },
        );
        const view = await backendApi.getChat(started.chat_id);
        const events = await backendApi.getEvents(started.chat_id).catch(() => []);
        setChatState({
          chatId: started.chat_id,
          status: view.status,
          hypothesis: view.hypothesis || baseIssue?.rootCause || '',
          confidence: view.confidence || 0.85,
          plan: view.plan || [],
          constraints: view.plan_constraints || [],
          codeBlocks: view.code_blocks || [],
          messages: view.messages || [],
          events,
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Explain request failed';
        setChatState((prev) => ({
          ...prev,
          status: 'failed',
          messages: [...prev.messages, { role: 'assistant', content: `Backend error: ${msg}` }],
        }));
        return;
      }
    }

    setChatState((prev) => ({ ...prev, status: 'preparing' }));
    setTimeout(() => {
      setChatState((prev) => ({
        ...prev,
        status: 'ready',
        hypothesis:
          issueDetail?.rootCause ||
          `Investigated #${activeNumber} in ${bundle.id}. Connect API Endpoint in the sidebar for live Researcher output.`,
        confidence: issueDetail?.confidence || 0.88,
        plan: issueDetail?.plan?.length
          ? issueDetail.plan
          : [
              'Reproduce the reported behavior with an automated regression test.',
              'Apply a minimal fix scoped strictly to the failing module.',
              'Run the full test suite to verify zero regressions.',
            ],
        events: [
          { id: 1, agent: 'researcher', tool: 'search_code', summary: `Scanned ${bundle.id} for issue #${activeNumber}` },
          { id: 2, agent: 'researcher', tool: 'read_file', summary: issueDetail?.files?.[0] || 'Analyzed entry points' },
        ],
        messages: [
          ...prev.messages,
          {
            role: 'assistant',
            content: `**Analysis Complete** (${Math.round((issueDetail?.confidence || 0.88) * 100)}% confidence): ${
              issueDetail?.rootCause || issueDetail?.summary || 'Plan prepared below.'
            }`,
          },
        ],
      }));
    }, 450);
  }

  /** @param {string} rawText */
  async function sendReviewText(rawText) {
    const content = rawText.trim();
    if (!content) return;
    setQuestion('');

    if (backendApi.isConfigured() && chatState.chatId) {
      const activeChatId = chatState.chatId;
      setChatState((prev) => ({
        ...prev,
        messages: [...prev.messages, { role: 'user', content }],
      }));
      try {
        const reply = await backendApi.sendMessage(activeChatId, content);
        setChatState((prev) => ({
          ...prev,
          constraints: [...prev.constraints, ...(reply.new_constraints || [])],
          messages: [...prev.messages, { role: 'assistant', content: reply.reply }],
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Message failed';
        setChatState((prev) => ({
          ...prev,
          messages: [...prev.messages, { role: 'assistant', content: `Error: ${msg}` }],
        }));
      }
      return;
    }

    const looksLikeRule = /\b(don't|do not|keep|avoid|only|must|constraint)\b/i.test(content);
    setChatState((prev) => ({
      ...prev,
      constraints: looksLikeRule ? [...prev.constraints, content] : prev.constraints,
      messages: [
        ...prev.messages,
        { role: 'user', content },
        {
          role: 'assistant',
          content: looksLikeRule
            ? `Noted constraint: **${content}**. Added to \`plan_constraints\` for the Coder & Reviewer agents.`
            : `In context of **#${activeNumber}** (${bundle.id}): ${issueDetail?.expected || issueDetail?.summary || 'Reviewing issue discussion.'}`,
        },
      ],
    }));
  }

  const sourceIssues = remoteFilteredIssues || issues;
  const filtered = sourceIssues.filter((iss) => {
    const matchesQuery = (`#${iss.number} ${iss.title}`).toLowerCase().includes(query.trim().toLowerCase());
    if (!matchesQuery) return false;
    if (remoteFilteredIssues || labelFilter === 'all') return true;
    const labels = (iss.labels || []).map((/** @type {string} */ l) => String(l).toLowerCase());
    if (labelFilter === 'good_first_issue') return labels.some((/** @type {string} */ l) => l.includes('good first'));
    if (labelFilter === 'help_wanted') return labels.some((/** @type {string} */ l) => l.includes('help wanted'));
    if (labelFilter === 'bounty') {
      return Boolean(iss.bounty) || labels.some((/** @type {string} */ l) => l.includes('bounty') || l.includes('$'));
    }
    return true;
  });

  return (
    <main className="flex-1 min-h-0 lg:h-full w-full p-md lg:px-lg lg:py-md flex flex-col lg:overflow-y-auto">
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-md items-stretch">
        {/* Left: Issue Selector + Draft Notes */}
        <div className="lg:col-span-4 min-h-0 flex flex-col gap-md">
          <section className="pp-bento-card flex-1 min-h-0 rounded-2xl border p-md flex flex-col gap-sm">
            <div className="flex items-center justify-between shrink-0">
              <div>
                <span className="font-mono text-mono-xs text-sky-400 uppercase">Choose Discussion</span>
                <h2 className="font-display text-2xl text-dark-on-surface font-medium leading-tight">
                  Open <em className="italic text-dark-primary font-normal">Issues</em>
                </h2>
              </div>
              <span className="font-mono text-mono-xs text-dark-on-surface-variant">{filtered.length}</span>
            </div>

            <div className="flex flex-wrap gap-xs shrink-0">
              {[
                ['all', 'All'],
                ['good_first_issue', 'Good First'],
                ['help_wanted', 'Help Wanted'],
                ['bounty', 'Bounty'],
              ].map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLabelFilter(id)}
                  className={`px-sm py-0.5 rounded-full font-mono text-mono-xs border transition-colors ${
                    labelFilter === id
                      ? 'bg-dark-primary/15 border-dark-primary text-dark-primary'
                      : 'bg-white/[0.03] border-white/[0.08] text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by title or #number..."
              className="h-9 px-md rounded-xl bg-white/[0.04] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface placeholder:text-dark-on-surface-variant focus:outline-none focus:border-dark-primary/60 shrink-0"
            />

            <div className="flex-1 min-h-0 flex flex-col gap-xs overflow-y-auto pp-scrollbar pr-xs">
              {filtered.length ? (
                filtered.map((iss) => {
                  const active = Number(iss.number) === activeNumber;
                  return (
                    <button
                      key={iss.number}
                      type="button"
                      onClick={() => onSelectIssue?.(iss.number)}
                      className={`p-sm rounded-xl border text-left transition-colors shrink-0 ${
                        active
                          ? 'bg-dark-primary/10 border-dark-primary/45 text-dark-on-surface'
                          : 'bg-white/[0.025] border-white/[0.06] text-dark-on-surface-variant hover:bg-white/[0.05] hover:text-dark-on-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-xs">
                        <span className="font-mono text-mono-xs text-dark-primary">#{iss.number}</span>
                        <span className="font-mono text-mono-xs">{iss.comments ?? 0} comments</span>
                      </div>
                      <p className="font-label text-label-md text-dark-on-surface mt-xs">{iss.title}</p>
                    </button>
                  );
                })
              ) : (
                <p className="font-body text-body-md text-dark-on-surface-variant">No matching issues.</p>
              )}
            </div>
          </section>

          {/* Compact Tab-Private Review Draft */}
          <section className="pp-bento-card shrink-0 rounded-2xl border p-md flex flex-col gap-xs">
            <div className="flex items-center justify-between">
              <label htmlFor="review-note" className="font-display text-lg text-dark-on-surface">
                Review Draft Notes
              </label>
              <span className="font-mono text-mono-xs text-dark-on-surface-variant">
                {draftStatus || 'Saved in tab'}
              </span>
            </div>
            <textarea
              id="review-note"
              rows={2}
              value={draft}
              onChange={(e) => updateDraft(e.target.value)}
              placeholder="Write review findings, edge cases, or test ideas..."
              className="w-full p-sm rounded-xl bg-black/45 border border-white/[0.1] text-dark-on-surface placeholder:text-dark-on-surface-variant font-body text-body-md focus:outline-none focus:border-dark-primary"
            />
          </section>
        </div>

        {/* Right: Issue Summary + Full-Height Explain & Review Thread */}
        <div className="lg:col-span-8 min-h-0 flex flex-col gap-md">
          <section className="pp-bento-card shrink-0 rounded-2xl border p-md flex flex-col gap-sm">
            <div className="flex flex-wrap items-start justify-between gap-sm">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-sm flex-wrap">
                  <span className="font-mono text-mono-xs text-dark-primary uppercase">
                    Issue #{activeNumber} · {issueDetail?.state || 'open'}
                  </span>
                  {issueDetail?.author && (
                    <span className="font-mono text-mono-xs text-dark-on-surface-variant">
                      by @{issueDetail.author}
                    </span>
                  )}
                  {typeof issueDetail?.url === 'string' && issueDetail.url.startsWith('http') && (
                    <a
                      href={issueDetail.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-mono-xs text-sky-400 hover:underline"
                    >
                      GitHub ↗
                    </a>
                  )}
                </div>
                <h2 className="font-display text-headline-md text-dark-on-surface mt-0.5 truncate">
                  {issueDetail?.title || 'Select an issue to review'}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-xs shrink-0">
                <a
                  href={pageHref('workspace', repo, String(activeNumber))}
                  className="h-8 px-sm rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.12] inline-flex items-center font-label text-label-md text-dark-on-surface"
                >
                  Open in Workspace →
                </a>
                <button
                  type="button"
                  onClick={runExplain}
                  disabled={chatState.status === 'preparing'}
                  className="h-8 px-md rounded-xl bg-dark-primary hover:bg-reach-green text-dark-on-primary hover:text-dark-on-surface font-label text-label-md transition-colors disabled:opacity-50"
                >
                  {chatState.status === 'preparing' ? 'Analyzing…' : 'Run Explain Analysis'}
                </button>
              </div>
            </div>

            {loadingIssue && (
              <p className="font-mono text-mono-xs text-dark-on-surface-variant">Refreshing issue thread from GitHub…</p>
            )}

            <div className="p-sm rounded-xl bg-black/40 border border-white/[0.07] font-body text-body-md text-dark-on-surface-variant whitespace-pre-wrap max-h-20 overflow-y-auto pp-scrollbar">
              {issueDetail?.body || 'No description provided.'}
            </div>

            {issueDetail?.threadComments?.length > 0 && (
              <details className="pt-xs border-t border-white/[0.07]">
                <summary className="cursor-pointer font-mono text-mono-xs text-dark-on-surface-variant uppercase">
                  Discussion Comments ({issueDetail.threadComments.length})
                </summary>
                <div className="mt-xs flex flex-col gap-xs max-h-28 overflow-y-auto pp-scrollbar">
                  {issueDetail.threadComments.map((/** @type {any} */ c) => (
                    <article key={c.id} className="p-sm rounded-xl bg-white/[0.025] border border-white/[0.06]">
                      <span className="font-mono text-mono-xs text-dark-primary">@{c.author}</span>
                      <p className="font-body text-body-md text-dark-on-surface-variant mt-xs whitespace-pre-wrap">
                        {c.body}
                      </p>
                    </article>
                  ))}
                </div>
              </details>
            )}
          </section>

          <SolvePanel chatId={chatState.chatId || null} explainStatus={chatState.status || ''} />

          {/* AI Hypothesis, Plan & Interactive Review Chat */}
          <section className="pp-bento-card flex-1 min-h-[640px] rounded-2xl border p-md flex flex-col gap-sm">
            <div className="flex flex-wrap items-center justify-between gap-sm shrink-0">
              <div className="flex items-baseline gap-sm flex-wrap">
                <span className="font-mono text-mono-xs text-sky-400 uppercase">Explain &amp; Review</span>
                <h3 className="font-display text-xl text-dark-on-surface font-medium">
                  Hypothesis, <em className="italic text-dark-primary font-normal">Plan &amp; Constraints</em>
                </h3>
              </div>
              <span className="px-sm py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface-variant">
                {backendApi.isConfigured() ? `Backend: ${backendApi.baseUrl}` : 'Preview Mode (API Ready)'}
              </span>
            </div>

            {(chatState.hypothesis || chatState.codeBlocks?.length > 0 || chatState.events?.length > 0) && (
              <div className="shrink-0 max-h-40 overflow-y-auto pp-scrollbar flex flex-col gap-xs pr-xs">
                {chatState.hypothesis && (
                  <div className="p-sm rounded-xl bg-white/[0.03] border border-white/[0.08] flex flex-col gap-xs">
                    <div className="flex items-center justify-between gap-sm">
                      <span className="font-mono text-mono-xs text-dark-primary uppercase">Root Cause Hypothesis</span>
                      <span className="font-mono text-mono-xs text-dark-on-surface">
                        Confidence: {Math.round((chatState.confidence || 0.85) * 100)}%
                      </span>
                    </div>
                    <p className="font-body text-body-md text-dark-on-surface">
                      <MarkdownText text={chatState.hypothesis} />
                    </p>
                    {chatState.plan?.length > 0 && (
                      <ol className="list-decimal list-inside flex flex-col gap-0.5 font-body text-body-md text-dark-on-surface-variant pt-xs border-t border-white/[0.06]">
                        {chatState.plan.map((step, i) => (
                          <li key={i}>
                            <MarkdownText text={step} />
                          </li>
                        ))}
                      </ol>
                    )}
                    {chatState.constraints?.length > 0 && (
                      <div className="flex flex-wrap gap-xs pt-xs border-t border-white/[0.06]">
                        <span className="font-mono text-mono-xs text-amber-300">Constraints:</span>
                        {chatState.constraints.map((c, i) => (
                          <span
                            key={i}
                            className="px-xs py-0.5 rounded-md bg-amber-400/10 border border-amber-400/25 font-mono text-mono-xs text-amber-200"
                          >
                            {c}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {chatState.codeBlocks?.length > 0 && (
                  <div className="flex flex-col gap-xs">
                    <span className="font-mono text-mono-xs text-sky-400 uppercase">Referenced Code</span>
                    {chatState.codeBlocks.map((blk, i) => (
                      <div key={i} className="rounded-xl border border-white/[0.08] bg-black/50 p-sm">
                        <div className="font-mono text-mono-xs text-dark-primary mb-xs">{blk.path || blk.file || 'snippet'}</div>
                        <pre className="font-mono text-mono-xs text-dark-on-surface-variant overflow-auto max-h-32">
                          {blk.content || blk.code || ''}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}

                {chatState.events?.length > 0 && (
                  <details className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-sm">
                    <summary className="cursor-pointer font-mono text-mono-xs text-sky-400">
                      Agent Trace Events ({chatState.events.length})
                    </summary>
                    <div className="mt-sm flex flex-col gap-1 max-h-32 overflow-y-auto pp-scrollbar">
                      {chatState.events.map((ev, i) => (
                        <div key={ev.id || i} className="font-mono text-mono-xs text-dark-on-surface-variant">
                          <span className="text-dark-primary">[{ev.agent || 'agent'}]</span> {ev.tool || ''}{' '}
                          {ev.summary || ev.output || ''}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}

            <ChatThread
              title="Engineering Thread"
              messages={chatState.messages}
              prompts={[
                'Explain root cause',
                'Keep public signature unchanged',
                'Show edge cases & tests',
                'Summarize the plan',
              ]}
              inputValue={question}
              onInputChange={setQuestion}
              onSend={sendReviewText}
              onRegenerate={() => {
                setChatState((prev) => {
                  const list = [...prev.messages];
                  if (list.length && list[list.length - 1].role === 'assistant') list.pop();
                  return { ...prev, messages: list };
                });
                sendReviewText('Summarize the root cause and fix plan concisely.');
              }}
              placeholder="Ask about this issue or add a constraint (e.g. 'Keep public signature unchanged')..."
            />
          </section>
        </div>
      </div>
    </main>
  );
}
