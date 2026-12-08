import { useState } from 'react';
import ArchMeshSvg from '../components/ArchMeshSvg.jsx';
import ChatThread from '../components/ChatThread.jsx';
import { pageHref } from '../navigation.js';

function formatCompact(n) {
  const num = Number(n || 0);
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return num.toLocaleString();
}

function trackCardPointer(e) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(1)}px`);
  e.currentTarget.style.setProperty('--my', `${(e.clientY - r.top).toFixed(1)}px`);
}

function LanguageDonut({ languages = [] }) {
  const r = 50;
  const cx = 70;
  const cy = 70;
  const circ = 2 * Math.PI * r;
  /** @type {{ name: string, color: string, dash: number, offset: number, nextEnd: number }[]} */
  const segments = languages.reduce(
    (/** @type {{ name: string, color: string, dash: number, offset: number, nextEnd: number }[]} */ acc, lang) => {
      const dash = (lang.pct / 100) * circ;
      const prevEnd = acc.length ? acc[acc.length - 1].nextEnd : 0;
      acc.push({ name: lang.name, color: lang.color, dash, offset: prevEnd, nextEnd: prevEnd + dash });
      return acc;
    },
    [],
  );

  return (
    <svg viewBox="0 0 140 140" className="w-28 h-28 shrink-0" aria-label="Language distribution donut chart">
      {segments.map((seg) => (
        <circle
          key={seg.name}
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={seg.color}
          strokeWidth="14"
          strokeDasharray={`${seg.dash.toFixed(2)} ${circ.toFixed(2)}`}
          strokeDashoffset={(-seg.offset).toFixed(2)}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      ))}
      <text
        x={cx}
        y={cy + 4}
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="JetBrains Mono, monospace"
        fontSize="13"
        fontWeight="600"
      >
        {languages.length} Langs
      </text>
    </svg>
  );
}

export default function RepositoryPage({ repo, bundle }) {
  const arch = bundle.architecture;
  const stack = bundle.techStack;
  const ov = bundle.overview;
  const issues = bundle.issues || [];
  const meta = bundle.issuesMeta || {};

  const [selectedNodeId, setSelectedNodeId] = useState(arch?.nodes?.[0]?.id || null);
  const [chatContext, setChatContext] = useState(/** @type {string | null} */ (null)); // null = bento grid
  const [chatInput, setChatInput] = useState('');
  const [chatLog, setChatLog] = useState(
    /** @type {Record<string, { role: string, text: string }[]>} */ ({
      overview: [
        {
          role: 'assistant',
          text: `I've summarized **${bundle.id}**. Ask me about what the project does, installation steps, or how to contribute.`,
        },
      ],
      issues: [
        {
          role: 'assistant',
          text: `Showing **${meta.total ?? issues.length} open issues** for **${bundle.id}**. Pick any issue to inspect its root cause or jump into Chat Review.`,
        },
      ],
    }),
  );

  const selectedNode = arch?.nodes?.find((n) => n.id === selectedNodeId) || arch?.nodes?.[0];

  function sendQuickChat(ctx, promptText) {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    const reply =
      ctx === 'overview'
        ? `[${bundle.id}] ${ov.readmeSummary} Install/run: \`${ov.installCmd}\`.`
        : `[${bundle.id}] Found ${issues.length} indexed open issues. Top starter: **#${issues[0]?.number || 1} ${issues[0]?.title || ''}**.`;

    setChatLog((prev) => ({
      ...prev,
      [ctx]: [...(prev[ctx] || []), { role: 'user', text: trimmed }, { role: 'assistant', text: reply }],
    }));
  }

  if (chatContext) {
    const messages = chatLog[chatContext] || [];
    const quickPrompts =
      chatContext === 'overview'
        ? ['How do I run this locally?', 'What problem does it solve?', 'How do I contribute?']
        : ['Which issue is best for a first PR?', 'Summarize open bugs'];

    return (
      <section className="flex-1 min-h-0 lg:h-full flex flex-col max-w-[1440px] w-full mx-auto p-md lg:px-lg lg:py-md gap-md lg:overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-sm pb-sm border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-sm flex-wrap">
            <button
              type="button"
              onClick={() => setChatContext(null)}
              className="inline-flex items-center gap-xs h-9 px-md rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-dark-on-surface font-label text-label-md transition-colors"
            >
              ← Overview Grid
            </button>
            <button
              type="button"
              onClick={() => setChatContext('overview')}
              className={`h-9 px-md rounded-lg font-label text-label-md transition-colors ${
                chatContext === 'overview'
                  ? 'bg-dark-primary text-dark-on-primary'
                  : 'bg-white/[0.04] text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              Project Overview
            </button>
            <button
              type="button"
              onClick={() => setChatContext('issues')}
              className={`h-9 px-md rounded-lg font-label text-label-md transition-colors ${
                chatContext === 'issues'
                  ? 'bg-dark-primary text-dark-on-primary'
                  : 'bg-white/[0.04] text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              Open Issues
            </button>
          </div>
          <a
            href={pageHref('workspace', repo)}
            className="font-mono text-mono-xs text-dark-primary hover:underline"
          >
            Open Full Developer Workspace →
          </a>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-md">
          <div className="pp-bento-card lg:col-span-5 flex flex-col gap-md p-md rounded-2xl border overflow-y-auto pp-scrollbar">
            <h2 className="font-display text-headline-md text-dark-on-surface">
              {chatContext === 'overview' ? 'Repository Summary' : 'Issues Explorer'}
            </h2>
            {chatContext === 'overview' ? (
              <>
                <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                  {ov.readmeSummary}
                </p>
                <div className="p-md rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-xs">
                  <span className="font-mono text-mono-xs text-sky-400 uppercase">Highlights</span>
                  {ov.features.map((f) => (
                    <p key={f} className="font-body text-body-md text-dark-on-surface">
                      • {f}
                    </p>
                  ))}
                </div>
                <div className="p-md rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-xs">
                  <span className="font-mono text-mono-xs text-dark-primary uppercase">Run Locally</span>
                  <code className="font-mono text-mono-xs text-sky-300">{ov.installCmd}</code>
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-xs">
                {issues.slice(0, 6).map((iss) => (
                  <a
                    key={iss.number}
                    href={pageHref('review', repo, iss.number)}
                    className="p-sm rounded-xl border bg-white/[0.025] border-white/[0.06] hover:border-dark-primary/45 transition-colors flex flex-col gap-1"
                  >
                    <p className="font-label text-label-md text-dark-on-surface">
                      #{iss.number} {iss.title}
                    </p>
                    <span className="font-mono text-mono-xs text-dark-on-surface-variant">
                      {iss.labels.join(' · ') || 'open'} → Review
                    </span>
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="pp-bento-card lg:col-span-7 min-h-0 flex flex-col p-md rounded-2xl border overflow-hidden">
            <ChatThread
              title={chatContext === 'overview' ? 'Context: Project Overview' : 'Context: Open Issues'}
              messages={messages}
              prompts={quickPrompts}
              inputValue={chatInput}
              onInputChange={setChatInput}
              onSend={(text) => sendQuickChat(chatContext, text)}
              onRegenerate={() => {
                setChatLog((prev) => {
                  const list = [...(prev[chatContext] || [])];
                  if (list.length && list[list.length - 1].role === 'assistant') list.pop();
                  return { ...prev, [chatContext]: list };
                });
                sendQuickChat(chatContext, 'Summarize the key findings concisely.');
              }}
              placeholder="Ask PatchPilot about this repository..."
            />
          </div>
        </div>
      </section>
    );
  }

  return (
    <main className="flex-1 p-md lg:px-lg lg:py-md max-w-[1440px] w-full mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-md items-stretch">
        {/* Card 01: Project Overview */}
        <section
          onPointerMove={trackCardPointer}
          className="pp-bento-card pp-card-enter lg:col-span-6 flex flex-col justify-between gap-md p-lg rounded-2xl border text-left"
        >
          <div className="flex flex-col gap-xl">
            <div className="flex items-start justify-between gap-md">
              <div className="flex flex-col gap-xs">
                <span className="font-mono text-mono-xs text-sky-400/90 uppercase tracking-wider">01 / Overview</span>
                <h2 className="font-display text-2xl text-dark-on-surface font-medium">
                  Project <em className="italic text-dark-primary font-normal">Overview</em>
                </h2>
                <p className="font-mono text-mono-xs text-dark-on-surface-variant">README Summary &amp; Repository Pulse</p>
              </div>
              <span className="inline-flex items-center px-sm py-0.5 rounded-full bg-white/[0.06] font-mono text-mono-xs text-dark-on-surface-variant">
                {ov.license}
              </span>
            </div>

            <div className="flex flex-col gap-lg">
              <p className="font-display text-lg text-dark-on-surface text-pretty leading-relaxed">
                {ov.description}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-xl pt-md border-t border-white/[0.06]">
                <div className="flex flex-col gap-xs">
                  <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase tracking-wider">
                    Summary
                  </span>
                  <p className="font-display text-base text-dark-on-surface-variant leading-relaxed">
                    {ov.problemSolved}
                  </p>
                </div>
                <div className="flex flex-col gap-xs">
                  <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase tracking-wider">
                    Highlights
                  </span>
                  <ul className="flex flex-col gap-xs font-display text-base text-dark-on-surface-variant">
                    {ov.features.slice(0, 3).map((f) => (
                      <li key={f} className="flex items-center gap-xs">
                        <span className="w-1.5 h-1.5 rounded-full bg-dark-primary shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-md pt-md border-t border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-lg tabular-nums">
              <div className="flex items-baseline gap-xs">
                <span className="font-label text-label-md text-dark-on-surface">{formatCompact(ov.stars)}</span>
                <span className="font-mono text-mono-xs text-dark-on-surface-variant">stars</span>
              </div>
              <div className="flex items-baseline gap-xs">
                <span className="font-label text-label-md text-dark-on-surface">{formatCompact(ov.forks)}</span>
                <span className="font-mono text-mono-xs text-dark-on-surface-variant">forks</span>
              </div>
              <span className="font-mono text-mono-xs text-dark-primary">{ov.activity}</span>
            </div>
            <div className="flex items-center gap-md">
              <button
                type="button"
                onClick={() => setChatContext('overview')}
                className="font-label text-label-md text-dark-primary hover:underline"
              >
                Ask Overview →
              </button>
            </div>
          </div>
        </section>

        {/* Card 02: Open Issues */}
        <section
          onPointerMove={trackCardPointer}
          style={{ animationDelay: '70ms' }}
          className="pp-bento-card pp-card-enter lg:col-span-6 flex flex-col justify-between gap-md p-lg rounded-2xl border text-left"
        >
          <div className="flex flex-col gap-md">
            <div className="flex items-start justify-between gap-md">
              <div className="flex flex-col gap-xs">
                <span className="font-mono text-mono-xs text-sky-400/90 uppercase tracking-wider">02 / Issues</span>
                <h2 className="font-display text-2xl text-dark-on-surface font-medium">
                  Open <em className="italic text-dark-primary font-normal">Issues</em>
                </h2>
                <p className="font-mono text-mono-xs text-dark-on-surface-variant">Contribution Queue</p>
              </div>
              <div className="text-right tabular-nums">
                <span className="font-display text-headline-md text-dark-on-surface">
                  {Number(meta.total ?? issues.length).toLocaleString()}
                </span>
                <p className="font-mono text-mono-xs text-dark-on-surface-variant">open</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-sm py-md border-y border-white/[0.06] tabular-nums">
              <div className="flex flex-col gap-xs">
                <span className="font-mono text-mono-xs text-dark-on-surface-variant">Good First</span>
                <p className="font-label text-label-lg text-dark-on-surface">{meta.goodFirst ?? 0}</p>
              </div>
              <div className="flex flex-col gap-xs">
                <span className="font-mono text-mono-xs text-dark-on-surface-variant">Help Wanted</span>
                <p className="font-label text-label-lg text-dark-on-surface">{meta.helpWanted ?? 0}</p>
              </div>
              <div className="flex flex-col gap-xs">
                <span className="font-mono text-mono-xs text-dark-on-surface-variant">Bounty</span>
                <p className="font-label text-label-lg text-dark-primary">{meta.bounties ?? 0}</p>
              </div>
            </div>

            <div className="flex flex-col gap-xs">
              {issues.length ? (
                issues.slice(0, 3).map((iss) => (
                  <a
                    key={iss.number}
                    href={pageHref('review', repo, iss.number)}
                    className="p-md rounded-xl bg-white/[0.025] hover:bg-white/[0.06] border border-white/[0.06] hover:border-dark-primary/40 flex flex-col gap-xs transition-colors"
                  >
                    <div className="flex items-start justify-between gap-sm">
                      <p className="font-body text-body-md text-dark-on-surface font-medium leading-snug">
                        #{iss.number} {iss.title}
                      </p>
                      <span className="font-mono text-mono-xs text-dark-on-surface-variant shrink-0 pt-0.5">
                        {iss.difficulty}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                      {iss.summary}
                    </p>
                    <div className="flex flex-wrap items-center gap-xs pt-0.5">
                      {(iss.labels || []).slice(0, 2).map((lbl) => (
                        <span
                          key={lbl}
                          className="px-xs py-0.5 rounded-sm bg-sky-400/10 text-sky-300 font-mono text-mono-xs"
                        >
                          {lbl}
                        </span>
                      ))}
                      {iss.bounty && (
                        <span className="px-xs py-0.5 rounded-sm bg-dark-primary/15 text-dark-primary font-mono text-mono-xs">
                          {iss.bounty}
                        </span>
                      )}
                    </div>
                  </a>
                ))
              ) : (
                <p className="font-body text-body-md text-dark-on-surface-variant">
                  No open issues listed on this repository right now.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-md border-t border-white/[0.06]">
            <a
              href={pageHref('review', repo, issues[0]?.number)}
              className="font-mono text-mono-xs text-sky-400 hover:underline"
            >
              Chat Review →
            </a>
            <a href={pageHref('workspace', repo, issues[0]?.number)} className="font-label text-label-md text-dark-primary hover:underline">
              Explore in Workspace →
            </a>
          </div>
        </section>

        {/* Card 03: Repository Architecture */}
        <section
          onPointerMove={trackCardPointer}
          style={{ animationDelay: '130ms' }}
          className="pp-bento-card pp-card-enter lg:col-span-7 flex flex-col justify-between gap-md p-lg rounded-2xl border text-left"
        >
          <div className="flex flex-col gap-md">
            <div className="flex items-start justify-between gap-md">
              <div className="flex flex-col gap-xs">
                <span className="font-mono text-mono-xs text-sky-400/90 uppercase tracking-wider">03 / Topology</span>
                <h2 className="font-display text-2xl text-dark-on-surface font-medium">
                  Repository <em className="italic text-dark-primary font-normal">Architecture</em>
                </h2>
                <p className="font-mono text-mono-xs text-dark-on-surface-variant">
                  Interactive File Flow &amp; Dependency Map
                </p>
              </div>
              <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase">Interactive</span>
            </div>

            <div className="relative flex flex-col rounded-xl bg-white/[0.02] border border-white/[0.06] overflow-hidden">
              <div className="px-md py-sm border-b border-white/[0.06] flex flex-wrap items-center gap-xs">
                <span className="font-mono text-mono-xs text-dark-primary uppercase mr-xs">Workflow</span>
                {(arch?.workflow || []).map((step, idx) => (
                  <span key={step} className="inline-flex items-center gap-xs font-mono text-mono-xs text-dark-on-surface">
                    <span className="px-xs py-0.5 rounded-sm bg-white/[0.04]">{step}</span>
                    {idx < arch.workflow.length - 1 && <span className="text-dark-on-surface-variant">→</span>}
                  </span>
                ))}
              </div>

              <div className="p-sm">
                <ArchMeshSvg
                  architecture={arch}
                  selectedNodeId={selectedNode?.id}
                  onSelectNode={setSelectedNodeId}
                  viewBox="0 0 720 310"
                />
              </div>

              {selectedNode && (
                <div className="p-md border-t border-white/[0.06] flex flex-col gap-xs">
                  <div className="flex items-center justify-between gap-sm">
                    <span className="font-mono text-mono-xs text-dark-on-surface truncate">{selectedNode.path}</span>
                    <span className="font-mono text-mono-xs text-dark-primary uppercase shrink-0">
                      {selectedNode.role}
                    </span>
                  </div>
                  <pre className="font-mono text-mono-xs text-dark-on-surface-variant bg-white/[0.03] px-sm py-xs rounded-md overflow-hidden text-ellipsis whitespace-nowrap">
                    {selectedNode.snippet}
                  </pre>
                </div>
              )}

              {arch?.directories?.length > 0 && (
                <div className="px-md py-sm border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-sm">
                  {arch.directories.slice(0, 4).map((d) => (
                    <div
                      key={d.path}
                      className="px-sm py-xs rounded-md bg-white/[0.025] border border-white/[0.05] flex flex-col gap-0.5 min-w-0"
                    >
                      <span className="font-mono text-mono-xs text-dark-primary truncate">{d.path}</span>
                      <span className="font-body text-body-md text-dark-on-surface-variant truncate">{d.role}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-md border-t border-white/[0.06]">
            <span className="font-mono text-mono-xs text-dark-on-surface-variant tabular-nums">
              {arch?.nodes?.length || 0} modules · {arch?.edges?.length || 0} import vectors
            </span>
            <a href={pageHref('architecture', repo)} className="font-label text-label-md text-dark-primary hover:underline">
              Inspect Architecture →
            </a>
          </div>
        </section>

        {/* Card 04: Technology Stack */}
        <section
          onPointerMove={trackCardPointer}
          style={{ animationDelay: '180ms' }}
          className="pp-bento-card pp-card-enter lg:col-span-5 flex flex-col justify-between gap-md p-lg rounded-2xl border text-left"
        >
          <div className="flex flex-col gap-md">
            <div className="flex flex-col gap-xs">
              <div className="flex items-center justify-between gap-sm">
                <span className="font-mono text-mono-xs text-sky-400/90 uppercase tracking-wider">04 / Stack</span>
                <span className="px-sm py-0.5 rounded-full bg-white/[0.06] text-dark-on-surface font-mono text-mono-xs whitespace-nowrap shrink-0">
                  {stack.languages[0]?.name} {stack.languages[0]?.pct}%
                </span>
              </div>
              <h2 className="font-display text-2xl text-dark-on-surface font-medium">
                Technology <em className="italic text-dark-primary font-normal">Stack</em>
              </h2>
              <p className="font-mono text-mono-xs text-dark-on-surface-variant">Languages, Runtimes &amp; Support Check</p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-lg">
              <LanguageDonut languages={stack.languages} />
              <div className="flex-1 w-full flex flex-col gap-sm">
                <div className="h-2 w-full rounded-full overflow-hidden flex bg-white/[0.06]">
                  {stack.languages.map((l) => (
                    <div
                      key={l.name}
                      style={{ width: `${l.pct}%`, background: l.color }}
                      title={`${l.name} ${l.pct}%`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-md gap-y-xs">
                  {stack.languages.map((l) => (
                    <div
                      key={l.name}
                      className="flex items-center gap-xs font-mono text-mono-xs text-dark-on-surface-variant"
                    >
                      <span className="w-2 h-2 rounded-full" style={{ background: l.color }} />
                      <span>
                        {l.name} {l.pct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-md pt-md border-t border-white/[0.06]">
              {stack.categories.map((cat) => (
                <div key={cat.group} className="p-sm rounded-lg bg-white/[0.025] border border-white/[0.05]">
                  <span className="font-mono text-mono-xs text-dark-primary uppercase">{cat.group}</span>
                  <p className="font-label text-label-md text-dark-on-surface mt-xs">{cat.items.join(' · ')}</p>
                </div>
              ))}
            </div>

            <div className="p-sm rounded-lg bg-white/[0.03] border border-white/[0.07] flex items-center justify-between gap-sm">
              <span className="font-mono text-mono-xs text-dark-on-surface-variant">Automation Support</span>
              <span className={`font-mono text-mono-xs ${bundle.supported ? 'text-dark-primary' : 'text-amber-300'}`}>
                {bundle.supportNote}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-md pt-md border-t border-white/[0.06]">
            <span className="font-mono text-mono-xs text-dark-on-surface-variant truncate">
              {stack.categories.flatMap((c) => c.items).slice(0, 4).join(' · ')}
            </span>
            <a
              href={pageHref('architecture', repo) + '#section-stack'}
              className="font-label text-label-md text-dark-primary whitespace-nowrap shrink-0 hover:underline"
            >
              Explore Stack →
            </a>
          </div>
        </section>
      </div>
    </main>
  );
}
