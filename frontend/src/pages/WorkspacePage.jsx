import { useEffect, useRef, useState } from 'react';
import { backendApi, practiceLocalPath, isPracticeRepo, loadDirectoryOrFile } from '../api.js';
import ArchMeshSvg from '../components/ArchMeshSvg.jsx';
import ChatThread from '../components/ChatThread.jsx';
import MarkdownText from '../components/MarkdownText.jsx';
import { pageHref } from '../navigation.js';

const CONTEXT_LABELS = {
  overview: 'Project Overview',
  issues: 'Open Issues',
  architecture: 'Repository Architecture',
  'tech-stack': 'Technology Stack',
};

const INITIAL_AGENTS = [
  { id: 'chat', name: 'Chat Agent', role: 'Conversation & Planning', state: 'Completed', summary: 'Parsed issue context and structured a minimal fix plan.', tools: ['parse_issue', 'build_plan'] },
  { id: 'researcher', name: 'Researcher Agent', role: 'Codebase & Root Cause', state: 'Completed', summary: 'Located target symbols and upstream callers.', tools: ['ripgrep', 'ast_trace'] },
  { id: 'tester', name: 'Tester Agent', role: 'Regression Test Author', state: 'Waiting', summary: 'Ready to reproduce issue and lock failing regression test.', tools: ['test_runner', 'lock_test'] },
  { id: 'coder', name: 'Coder Agent', role: 'Patch Implementation', state: 'Waiting', summary: 'Awaiting locked failing regression test before editing.', tools: ['apply_patch', 'lint_check'] },
  { id: 'reviewer', name: 'Reviewer Agent', role: 'Correctness & Diff Audit', state: 'Waiting', summary: 'Will verify full test suite and minimal diff rules.', tools: ['diff_audit', 'verify_suite'] },
];

const INITIAL_STAGES = [
  'Existing test suite execution',
  'Bug reproduction',
  'Regression test creation',
  'Regression test failure confirmation',
  'Regression test locked against coder edits',
  'Code implementation',
  'Regression test passing',
  'Existing tests passing',
  'Reviewer verification',
];

/**
 * @param {{
 *   repo: string,
 *   bundle: any,
 *   initialIssueNumber?: string,
 *   inspectorOpen: boolean,
 *   onToggleInspector?: (open: boolean) => void
 * }} props
 */
export default function WorkspacePage({
  repo,
  bundle,
  initialIssueNumber = '',
  inspectorOpen,
  onToggleInspector = undefined,
}) {
  /** @type {any[]} */
  const issues = bundle.issues || [];
  const initialIssue =
    issues.find((i) => Number(i.number) === Number(initialIssueNumber)) || issues[0] || null;
  /** @type {Record<string, any>} */
  const bundleFiles = bundle.files || {};

  const [ctx, setCtx] = useState('issues');
  const [issueFilter, setIssueFilter] = useState('all');
  const [issueQuery, setIssueQuery] = useState('');
  /** @type {[number | null, any]} */
  const [selectedIssueNum, setSelectedIssueNum] = useState(initialIssue?.number ?? null);
  const [selectedArchNodeId, setSelectedArchNodeId] = useState(bundle.architecture?.nodes?.[0]?.id || null);
  const [archZoom, setArchZoom] = useState(1);
  const [selectedTech, setSelectedTech] = useState(bundle.techStack?.languages?.[0]?.name || '');

  const [rtab, setRtab] = useState('code');
  const demoFileKeys = Object.keys(bundleFiles);
  const [activeFile, setActiveFile] = useState(demoFileKeys[0] || '');
  const [codeViewMode, setCodeViewMode] = useState('original');
  const [codeSearch, setCodeSearch] = useState('');
  const [dirPath, setDirPath] = useState('');
  /** @type {[{ key: string, kind: string, entries: any[], text: string, path: string, error: string }, any]} */
  const [liveBrowser, setLiveBrowser] = useState({ key: '', kind: 'dir', entries: [], text: '', path: '', error: '' });

  const [diffMode, setDiffMode] = useState('unified');
  const [patchStatus, setPatchStatus] = useState('pending');
  const [prCreated, setPrCreated] = useState(false);
  const [copiedFlag, setCopiedFlag] = useState('');
  const [planApproved, setPlanApproved] = useState(false);
  /** @type {[string | null, any]} */
  const [backendChatId, setBackendChatId] = useState(null);

  const [agents, setAgents] = useState(INITIAL_AGENTS);
  const [selectedAgentId, setSelectedAgentId] = useState('researcher');
  const [stages, setStages] = useState(INITIAL_STAGES.map((label) => ({ label, status: 'pending' })));
  const [devopsLogs, setDevopsLogs] = useState([
    `[env] Mounted workspace for ${bundle.id} (branch: ${bundle.branch})`,
    '[deps] Verified dependency manifest & test runner',
    '[ready] Click "Solve It" or "Run Pipeline" to simulate the test-first workflow',
  ]);
  const [pipelineRunning, setPipelineRunning] = useState(false);

  const [chatInput, setChatInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  /** @type {import('react').MutableRefObject<ReturnType<typeof setTimeout> | undefined>} */
  const streamRef = useRef(undefined);

  /** @type {[Record<string, Array<{ role: string, text: string, files?: string[], issueCard?: any }>>, any]} */
  const [chats, setChats] = useState(() => ({
    overview: [
      {
        role: 'assistant',
        text: `Welcome to **${bundle.id}**. I have indexed the repository structure and technology stack. Click any file below to inspect it in the Code Explorer.`,
        files: demoFileKeys.slice(0, 2),
      },
    ],
    issues: [
      initialIssue
        ? {
            role: 'assistant',
            text: `Investigating **#${initialIssue.number} ${initialIssue.title}**. Select another issue above, or click **Solve It** to run the test-first multi-agent pipeline.`,
            files: initialIssue.files || [],
            issueCard: initialIssue,
          }
        : {
            role: 'assistant',
            text: `No open issues were found in **${bundle.id}**. Ask me about the codebase or switch to Repository Architecture.`,
          },
    ],
    architecture: [
      {
        role: 'assistant',
        text: `Interactive topology loaded for **${bundle.id}**. Click any node on the diagram to inspect its source file and connections.`,
        files: bundle.architecture?.nodes?.[0]?.path ? [bundle.architecture.nodes[0].path] : [],
      },
    ],
    'tech-stack': [
      {
        role: 'assistant',
        text: `**${bundle.id}** uses **${bundle.techStack?.languages?.[0]?.name || 'multiple languages'}** (${bundle.techStack?.languages?.[0]?.pct || 100}%). Click any language or package above to inspect where it is used.`,
      },
    ],
  }));

  const needsLiveBrowser = !(demoFileKeys.length && !dirPath && (!activeFile || bundleFiles[activeFile]));
  const browserKey = `${repo}:${dirPath}`;
  const browserLoading = needsLiveBrowser && liveBrowser.key !== browserKey;

  useEffect(() => {
    let active = true;
    if (!needsLiveBrowser) return undefined;
    loadDirectoryOrFile(repo, dirPath, bundle)
      .then((res) => {
        if (!active) return;
        setLiveBrowser({
          key: browserKey,
          kind: res.kind,
          entries: res.entries || [],
          text: res.text || '',
          path: res.path || dirPath,
          error: '',
        });
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to load directory';
        setLiveBrowser({ key: browserKey, kind: 'dir', entries: [], text: '', path: dirPath, error: msg });
      });
    return () => {
      active = false;
    };
  }, [repo, dirPath, bundle, needsLiveBrowser, browserKey]);

  const selectedIssue =
    issues.find((i) => Number(i.number) === Number(selectedIssueNum)) || initialIssue || null;
  const filteredIssues = issues.filter((iss) => {
    const matchCat =
      issueFilter === 'all' ||
      iss.category === issueFilter ||
      (issueFilter === 'bounty' && iss.bounty);
    const q = issueQuery.trim().toLowerCase();
    const matchQ = !q || iss.title.toLowerCase().includes(q) || String(iss.number).includes(q);
    return matchCat && matchQ;
  });

  /**
   * @param {string} targetCtx
   * @param {string} role
   * @param {string} text
   * @param {{ files?: string[], issueCard?: any }} [extra]
   */
  function appendChat(targetCtx, role, text, extra = {}) {
    setChats((prev) => ({
      ...prev,
      [targetCtx]: [...(prev[targetCtx] || []), { role, text, ...extra }],
    }));
  }

  /** @param {string} filePath */
  function openFileInInspector(filePath) {
    const clean = filePath.split(':')[0];
    setRtab('code');
    if (bundleFiles[clean]) {
      setActiveFile(clean);
    } else {
      setActiveFile('');
      setDirPath(clean);
    }
    if (!inspectorOpen) onToggleInspector?.(true);
  }

  function triggerSolvePipeline() {
    if (pipelineRunning) return;
    if (backendApi.isConfigured()) {
      // The real pipeline lives on the issue Review page: Explain first, then Solve it there.
      window.location.href = pageHref('review', repo, String(selectedIssue?.number || initialIssueNumber || ''));
      return;
    }
    setPipelineRunning(true);
    setRtab('agents');
    if (!inspectorOpen) onToggleInspector?.(true);

    setAgents((prev) =>
      prev.map((a) => (['tester', 'coder', 'reviewer'].includes(a.id) ? { ...a, state: 'Working' } : a)),
    );
    setStages(INITIAL_STAGES.map((label, idx) => ({ label, status: idx < 3 ? 'passed' : 'running' })));
    setDevopsLogs((prev) => [
      ...prev,
      `[tester] Reproducing #${selectedIssue?.number || 1} and locking regression test…`,
      '[coder] Generating minimal patch satisfying locked regression test…',
    ]);

    setTimeout(() => {
      setAgents((prev) => prev.map((a) => ({ ...a, state: 'Completed' })));
      setStages(INITIAL_STAGES.map((label) => ({ label, status: 'passed' })));
      setDevopsLogs((prev) => [
        ...prev,
        '[test] All existing + regression tests passed.',
        '[reviewer] Diff verified against safety rules — ready for your approval in Diff & PR.',
      ]);
      setPipelineRunning(false);
      appendChat(
        ctx,
        'assistant',
        `Completed test-first verification for **#${selectedIssue?.number || 1} ${selectedIssue?.title || ''}**. Open **Diff & PR** in the inspector to review and approve the patch.`,
        { files: selectedIssue?.files || [] },
      );
    }, 900);
  }

  /** @param {string} raw */
  async function sendUserMessage(raw) {
    const text = raw.trim();
    if (!text) return;
    appendChat(ctx, 'user', text);
    const lower = text.toLowerCase();
    if (lower.includes('fix this') || lower.includes('solve') || lower.includes('regression test')) {
      triggerSolvePipeline();
      return;
    }

    if (backendApi.isConfigured()) {
      setStreaming(true);
      try {
        let cid = backendChatId;
        if (!cid) {
          const started = await backendApi.startChat(
            isPracticeRepo(repo)
              ? { localPath: practiceLocalPath(repo) }
              : { repoUrl: bundle.url, issueNumber: selectedIssue?.number || 1 },
          );
          cid = String(started.chat_id);
          setBackendChatId(cid);
        }
        const reply = await backendApi.sendMessage(cid, text);
        setStreaming(false);
        appendChat(ctx, 'assistant', reply.reply || 'Updated analysis.', {
          files: selectedIssue?.files || [],
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Request failed';
        setStreaming(false);
        appendChat(ctx, 'assistant', `Backend response unavailable (${msg}).`);
        return;
      }
    }

    setStreaming(true);
    clearTimeout(streamRef.current);
    streamRef.current = setTimeout(() => {
      setStreaming(false);
      const targetFiles = selectedIssue?.files?.length ? selectedIssue.files : demoFileKeys.slice(0, 2);
      const refHint = targetFiles[0] ? ` Key reference: \`${targetFiles[0]}\`.` : '';
      appendChat(
        ctx,
        'assistant',
        `Analyzed **"${text}"** in **${bundle.id}** (${CONTEXT_LABELS[/** @type {keyof typeof CONTEXT_LABELS} */ (ctx)]}).${refHint}`,
        { files: targetFiles },
      );
    }, 320);
  }

  /** @type {Record<string, string[]>} */
  const promptMap = {
    overview: ['What does this repository do?', 'How do I run tests locally?', 'Which files should I read first?'],
    issues: ['Fix this issue', 'Explain root cause', 'Write a regression test first', 'Show affected files'],
    architecture: ['Explain module dependencies', 'Trace entry points', 'Where are tests configured?'],
    'tech-stack': ['Summarize primary languages', 'Which test framework is used?'],
  };

  const activeDemoFile = bundleFiles[activeFile];
  /** @type {string[]} */
  const fileLines = activeDemoFile
    ? codeViewMode === 'modified' && activeDemoFile.modified
      ? activeDemoFile.modified
      : activeDemoFile.original
    : [];

  const activeAgent = agents.find((a) => a.id === selectedAgentId) || agents[0];

  return (
    <div className="flex-1 min-h-0 lg:h-full flex min-w-0 lg:overflow-hidden">
      {/* Main Central Column */}
      <main className="flex-1 min-h-0 flex flex-col justify-between min-w-0 w-full max-w-[1000px] mx-auto px-md lg:px-lg py-sm gap-sm">
        {/* Context Tabs Bar */}
        <div className="flex flex-wrap items-center justify-between gap-xs shrink-0">
          <div className="flex flex-wrap items-center gap-xs" role="tablist" aria-label="Workspace Contexts">
            {Object.entries(CONTEXT_LABELS).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCtx(key)}
                className={`h-8 px-sm rounded-lg font-mono text-mono-xs border transition-colors ${
                  ctx === key
                    ? 'bg-white/[0.1] border-white/[0.2] text-dark-on-surface'
                    : 'bg-white/[0.03] border-white/[0.07] text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {selectedIssue && (
            <a
              href={pageHref('review', repo, String(selectedIssue.number))}
              className="font-mono text-mono-xs text-dark-primary hover:underline"
            >
              Open Chat Review (#{selectedIssue.number}) →
            </a>
          )}
        </div>

        {/* Context Explorer Stage */}
        <section className="ws-glass w-full shrink-0 max-h-[205px] overflow-y-auto pp-scrollbar rounded-2xl border border-white/[0.09]">
          {ctx === 'overview' && (
            <div className="p-md lg:p-lg flex flex-col gap-sm">
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <span className="font-mono text-mono-xs text-sky-400 uppercase">Project Overview</span>
                <code className="px-sm py-xs rounded-lg bg-white/[0.04] border border-white/[0.08] font-mono text-mono-xs text-sky-300">
                  {bundle.overview.installCmd}
                </code>
              </div>
              <p className="font-body text-body-md text-dark-on-surface-variant">{bundle.overview.description}</p>
              {demoFileKeys.length > 0 && (
                <div className="flex flex-wrap gap-xs pt-xs border-t border-white/[0.06]">
                  {demoFileKeys.map((fk) => (
                    <button
                      key={fk}
                      type="button"
                      onClick={() => openFileInInspector(fk)}
                      className="px-sm py-xs rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.07] font-mono text-mono-xs text-sky-300"
                    >
                      {fk}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {ctx === 'issues' && (
            <div className="p-md lg:p-lg flex flex-col gap-md">
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <div className="flex items-center gap-sm">
                  <span className="font-mono text-mono-xs text-sky-400 uppercase tracking-wider">Open Issues</span>
                  <span className="font-mono text-mono-xs text-dark-on-surface-variant tabular-nums">
                    {filteredIssues.length} shown
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-xs">
                  {[
                    ['all', 'All'],
                    ['good_first_issue', 'Good First'],
                    ['bug', 'Bugs'],
                    ['help_wanted', 'Help Wanted'],
                  ].map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setIssueFilter(id)}
                      className={`h-7 px-sm rounded-full font-mono text-mono-xs border transition-colors ${
                        issueFilter === id
                          ? 'bg-white/[0.1] border-white/[0.2] text-dark-on-surface'
                          : 'bg-white/[0.03] border-white/[0.07] text-dark-on-surface-variant hover:text-dark-on-surface'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="search"
                value={issueQuery}
                onChange={(e) => setIssueQuery(e.target.value)}
                placeholder="Filter issues by title or #number..."
                className="h-9 px-md rounded-xl bg-white/[0.04] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface placeholder:text-dark-on-surface-variant focus:outline-none focus:border-dark-primary/60"
              />

              <div className="flex flex-wrap items-center gap-xs max-h-36 overflow-y-auto pp-scrollbar">
                {filteredIssues.slice(0, 12).map((iss) => {
                  const active = selectedIssue && iss.number === selectedIssue.number;
                  return (
                    <button
                      key={iss.number}
                      type="button"
                      onClick={() => {
                        setSelectedIssueNum(iss.number);
                        setPlanApproved(false);
                        appendChat(
                          'issues',
                          'assistant',
                          `Investigating **#${iss.number} ${iss.title}**. ${iss.summary}`,
                          { files: iss.files || [], issueCard: iss },
                        );
                      }}
                      className={`flex items-center gap-xs px-sm py-xs rounded-xl border text-left transition-colors ${
                        active
                          ? 'bg-white/[0.09] border-white/[0.2] text-dark-on-surface'
                          : 'bg-white/[0.025] border-white/[0.06] text-dark-on-surface-variant hover:bg-white/[0.05] hover:text-dark-on-surface'
                      }`}
                    >
                      <span className={`font-mono text-mono-xs ${active ? 'text-sky-400' : 'text-dark-on-surface-variant'}`}>
                        #{iss.number}
                      </span>
                      <span className="font-label text-label-md truncate max-w-[230px]">{iss.title}</span>
                    </button>
                  );
                })}
              </div>

              {selectedIssue && (
                <div className="flex flex-wrap items-center justify-between gap-sm pt-sm border-t border-white/[0.06]">
                  <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                    <span className="font-label text-label-lg text-dark-on-surface">
                      #{selectedIssue.number} {selectedIssue.title}
                    </span>
                    <p className="font-body text-body-md text-dark-on-surface-variant">{selectedIssue.summary}</p>
                  </div>
                  <div className="flex items-center gap-xs shrink-0">
                    {selectedIssue.files?.[0] && (
                      <button
                        type="button"
                        onClick={() => openFileInInspector(selectedIssue.files[0])}
                        className="px-sm py-xs rounded-lg bg-white/[0.05] border border-white/[0.1] font-mono text-mono-xs text-sky-300 hover:border-white/[0.2]"
                      >
                        Inspect File →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleInspector?.(!inspectorOpen)}
                      className="px-sm py-xs rounded-lg bg-dark-primary/15 border border-dark-primary/40 font-mono text-mono-xs text-dark-primary"
                    >
                      {inspectorOpen ? 'Hide Inspector' : 'Open Inspector'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {ctx === 'architecture' && (
            <div className="grid grid-cols-1 xl:grid-cols-12">
              <div className="xl:col-span-8 p-md border-b xl:border-b-0 xl:border-r border-white/[0.06] flex flex-col gap-sm">
                <div className="flex items-center justify-between gap-sm">
                  <span className="font-mono text-mono-xs text-sky-400 uppercase">Interactive Repository Topology</span>
                  <div className="flex items-center gap-xs">
                    <button
                      type="button"
                      onClick={() => setArchZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
                      className="h-7 px-sm rounded-md bg-white/[0.04] border border-white/[0.07] font-mono text-mono-xs"
                    >
                      -
                    </button>
                    <span className="font-mono text-mono-xs text-dark-on-surface-variant tabular-nums">
                      {Math.round(archZoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setArchZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}
                      className="h-7 px-sm rounded-md bg-white/[0.04] border border-white/[0.07] font-mono text-mono-xs"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="rounded-lg bg-white/[0.02] border border-white/[0.05] overflow-hidden p-xs">
                  <ArchMeshSvg
                    architecture={bundle.architecture}
                    selectedNodeId={selectedArchNodeId}
                    onSelectNode={setSelectedArchNodeId}
                    zoom={archZoom}
                    viewBox="0 0 720 310"
                  />
                </div>
              </div>
              <div className="xl:col-span-4 p-md flex flex-col justify-between gap-sm">
                {(() => {
                  const node =
                    bundle.architecture?.nodes?.find((/** @type {any} */ n) => n.id === selectedArchNodeId) ||
                    bundle.architecture?.nodes?.[0];
                  if (!node) return null;
                  return (
                    <>
                      <div className="flex flex-col gap-xs">
                        <span className="font-mono text-mono-xs text-sky-400 uppercase">{node.role}</span>
                        <h3 className="font-display text-headline-md text-dark-on-surface">{node.label}</h3>
                        <p className="font-body text-body-md text-dark-on-surface-variant">{node.summary}</p>
                      </div>
                      <div className="flex flex-col gap-xs">
                        <button
                          type="button"
                          onClick={() => openFileInInspector(node.path)}
                          className="px-sm py-xs rounded-lg bg-white/[0.03] border border-white/[0.08] font-mono text-mono-xs text-sky-300 text-left truncate"
                        >
                          {node.path}
                        </button>
                        <button
                          type="button"
                          onClick={() => sendUserMessage(`Explain responsibilities of ${node.label}`)}
                          className="h-8 px-sm rounded-lg bg-white/[0.06] border border-white/[0.12] font-label text-label-md text-dark-on-surface hover:bg-white/[0.1]"
                        >
                          Ask About {node.label}
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {ctx === 'tech-stack' && (
            <div className="p-md lg:p-lg flex flex-col gap-md">
              <div className="flex items-center justify-between">
                <span className="font-mono text-mono-xs text-sky-400 uppercase">Technology Stack Explorer</span>
                <span className="font-mono text-mono-xs text-dark-primary">{bundle.supportNote}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-xs">
                {(bundle.techStack?.languages || []).map((/** @type {any} */ lang) => (
                  <button
                    key={lang.name}
                    type="button"
                    onClick={() => setSelectedTech(lang.name)}
                    className={`p-sm rounded-lg text-left border transition-colors ${
                      selectedTech === lang.name
                        ? 'bg-white/[0.08] border-white/[0.2]'
                        : 'bg-white/[0.025] border-white/[0.06] hover:border-white/[0.14]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-xs">
                      <span className="font-label text-label-md text-dark-on-surface">{lang.name}</span>
                      <span className="font-mono text-mono-xs" style={{ color: lang.color }}>
                        {lang.pct}%
                      </span>
                    </div>
                    <span className="font-mono text-mono-xs text-dark-on-surface-variant">{lang.files}</span>
                  </button>
                ))}
              </div>
              {selectedTech && (
                <p className="font-body text-body-md text-dark-on-surface-variant">
                  {bundle.techStack?.details?.[selectedTech] || `${selectedTech} is part of ${bundle.id}.`}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Engineering Thread */}
        <ChatThread
          title={`Context: ${CONTEXT_LABELS[/** @type {keyof typeof CONTEXT_LABELS} */ (ctx)]}`}
          messages={chats[ctx] || []}
          prompts={promptMap[ctx] || []}
          inputValue={chatInput}
          onInputChange={setChatInput}
          onSend={sendUserMessage}
          onRegenerate={() => {
            setChats((prev) => {
              const list = [...(prev[ctx] || [])];
              if (list.length && list[list.length - 1].role === 'assistant') list.pop();
              return { ...prev, [ctx]: list };
            });
            sendUserMessage('Summarize the key findings concisely.');
          }}
          streaming={streaming}
          onStop={() => {
            clearTimeout(streamRef.current);
            setStreaming(false);
          }}
          onOpenFile={openFileInInspector}
          renderAttachment={(m) =>
            m.issueCard ? (
              <div className="ws-glass-subtle p-lg rounded-2xl border border-white/[0.09] flex flex-col gap-sm">
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <span className="font-display text-headline-md text-dark-on-surface">
                    Investigation · #{m.issueCard.number}
                  </span>
                  <div className="flex items-center gap-xs">
                    <button
                      type="button"
                      onClick={() => setPlanApproved((v) => !v)}
                      className={`h-8 px-sm rounded-lg border font-mono text-mono-xs transition-colors ${
                        planApproved
                          ? 'bg-dark-primary/15 border-dark-primary/50 text-dark-primary'
                          : 'bg-white/[0.04] border-white/[0.1] text-dark-on-surface-variant hover:text-dark-on-surface'
                      }`}
                    >
                      {planApproved ? 'Plan Approved' : 'Approve Plan'}
                    </button>
                    <button
                      type="button"
                      onClick={triggerSolvePipeline}
                      className="h-8 px-md rounded-lg bg-dark-primary hover:bg-reach-green text-dark-on-primary hover:text-dark-on-surface font-label text-label-md transition-colors"
                    >
                      {pipelineRunning ? 'Running…' : 'Solve It'}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-sm pt-xs border-t border-white/[0.06]">
                  <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                    <strong className="text-dark-on-surface font-semibold">Expected: </strong>
                    <MarkdownText text={m.issueCard.expected || 'Restores intended behavior.'} />
                  </p>
                  <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                    <strong className="text-dark-on-surface font-semibold">Current: </strong>
                    <MarkdownText text={m.issueCard.current || m.issueCard.summary || ''} />
                  </p>
                </div>
                {m.issueCard.rootCause && (
                  <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                    <strong className="text-dark-on-surface font-semibold">Root Cause: </strong>
                    <MarkdownText text={m.issueCard.rootCause} />
                  </p>
                )}
                {m.issueCard.proposedChanges && (
                  <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                    <strong className="text-dark-on-surface font-semibold">Proposed Plan: </strong>
                    <MarkdownText text={m.issueCard.proposedChanges} />
                  </p>
                )}
                {m.issueCard.plan?.length > 0 && (
                  <ol className="list-decimal list-inside flex flex-col gap-1 font-body text-body-md text-dark-on-surface-variant">
                    {m.issueCard.plan.map((/** @type {string} */ step, /** @type {number} */ sIdx) => (
                      <li key={sIdx}>
                        <MarkdownText text={step} />
                      </li>
                    ))}
                  </ol>
                )}
                {m.issueCard.testingStrategy && (
                  <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                    <strong className="text-dark-on-surface font-semibold">Testing Strategy: </strong>
                    <MarkdownText text={m.issueCard.testingStrategy} />
                  </p>
                )}
                {(m.issueCard.dependencies?.length > 0 || m.issueCard.risks) && (
                  <div className="flex flex-wrap items-center justify-between gap-xs pt-xs border-t border-white/[0.06]">
                    <div className="flex flex-wrap items-center gap-xs">
                      <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase">Deps:</span>
                      {(m.issueCard.dependencies || []).map((/** @type {string} */ dep) => (
                        <span
                          key={dep}
                          className="px-xs py-0.5 rounded-sm bg-white/[0.05] font-mono text-mono-xs text-dark-on-surface"
                        >
                          {dep}
                        </span>
                      ))}
                    </div>
                    {m.issueCard.risks && (
                      <span className="font-mono text-mono-xs text-dark-on-surface-variant">{m.issueCard.risks}</span>
                    )}
                  </div>
                )}
              </div>
            ) : null
          }
        />
      </main>

      {/* Collapsible Right Contextual Inspector */}
      <aside
        id="ws-right-panel"
        className={`pp-sidebar-transition ws-glass relative z-20 hidden lg:flex flex-col w-[410px] xl:w-[450px] shrink-0 lg:h-full border-l border-white/[0.07] overflow-hidden ${
          inspectorOpen ? '' : 'pp-sidebar-collapsed'
        }`}
      >
        <div className="flex items-center justify-between gap-xs px-lg h-14 border-b border-white/[0.06] bg-white/[0.02] min-w-[24rem]">
          <div className="flex items-center gap-xs" role="tablist" aria-label="Inspector Tabs">
            {[
              ['code', 'Code'],
              ['agents', 'Agents'],
              ['devops', 'DevOps'],
              ['diff', 'Diff & PR'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRtab(key)}
                className={`h-8 px-sm rounded-lg font-mono text-mono-xs border transition-colors ${
                  rtab === key
                    ? 'bg-white/[0.08] text-dark-on-surface border-white/[0.14]'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface border-transparent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="font-mono text-mono-xs text-sky-400 uppercase">{rtab}</span>
        </div>

        <div className="flex-1 flex flex-col min-w-[24rem] overflow-y-auto pp-scrollbar p-md gap-md">
          {rtab === 'code' && (
            <>
              {demoFileKeys.length > 0 && (
                <div className="flex flex-col gap-xs">
                  <span className="font-mono text-mono-xs text-sky-300 uppercase">Key Files</span>
                  <div className="flex flex-col gap-1 max-h-36 overflow-y-auto pp-scrollbar">
                    {demoFileKeys.map((fk) => (
                      <button
                        key={fk}
                        type="button"
                        onClick={() => setActiveFile(fk)}
                        className={`px-sm py-xs rounded-lg text-left font-mono text-mono-xs truncate ${
                          fk === activeFile
                            ? 'bg-white/[0.08] text-dark-on-surface border border-white/[0.14]'
                            : 'text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-white/[0.04]'
                        }`}
                      >
                        {fk}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeDemoFile ? (
                <>
                  <div className="flex items-center justify-between gap-xs pt-sm border-t border-white/[0.07]">
                    <span className="font-mono text-mono-xs text-dark-on-surface truncate">{activeFile}</span>
                    <div className="flex items-center gap-xs shrink-0">
                      {activeDemoFile.modified && (
                        <button
                          type="button"
                          onClick={() => setCodeViewMode((m) => (m === 'original' ? 'modified' : 'original'))}
                          className="px-xs py-0.5 rounded-md border border-white/[0.12] bg-white/[0.05] font-mono text-mono-xs text-sky-300"
                        >
                          {codeViewMode === 'modified' ? 'Modified' : 'Original'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(fileLines.join('\n')).catch(() => {});
                          setCopiedFlag('code');
                          setTimeout(() => setCopiedFlag(''), 1200);
                        }}
                        className="px-xs py-0.5 rounded-md border border-white/[0.08] bg-white/[0.03] font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface"
                      >
                        {copiedFlag === 'code' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={codeSearch}
                    onChange={(e) => setCodeSearch(e.target.value)}
                    placeholder="Search in file..."
                    className="h-8 px-sm rounded-lg bg-white/[0.04] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface placeholder:text-dark-on-surface-variant focus:outline-none"
                  />
                  <div className="rounded-lg border border-white/[0.07] bg-black/50 overflow-x-auto p-sm flex flex-col gap-0.5">
                    {fileLines.map((line, i) => {
                      const q = codeSearch.trim().toLowerCase();
                      const match = q && line.toLowerCase().includes(q);
                      return (
                        <div
                          key={i}
                          className={`font-mono text-mono-xs whitespace-pre px-xs rounded-sm ${
                            match
                              ? 'bg-sky-400/15 text-dark-on-surface border-l-2 border-sky-400'
                              : 'text-dark-on-surface-variant'
                          }`}
                        >
                          {line}
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => sendUserMessage(`Explain the logic in ${activeFile}`)}
                    className="h-9 px-md rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] font-label text-label-md text-dark-on-surface transition-colors"
                  >
                    Ask Chat About {activeFile.split('/').pop()}
                  </button>
                </>
              ) : (
                <div className="flex flex-col gap-sm">
                  <div className="flex items-center justify-between gap-xs">
                    <span className="font-mono text-mono-xs text-sky-300 truncate">
                      {repo}/{dirPath}
                    </span>
                    {dirPath && (
                      <button
                        type="button"
                        onClick={() => setDirPath(dirPath.split('/').slice(0, -1).join('/'))}
                        className="px-xs py-0.5 rounded-md bg-white/[0.05] border border-white/[0.1] font-mono text-mono-xs"
                      >
                        Up
                      </button>
                    )}
                  </div>
                  {browserLoading ? (
                    <p className="font-mono text-mono-xs text-dark-on-surface-variant">Loading from GitHub…</p>
                  ) : liveBrowser.error ? (
                    <p className="font-mono text-mono-xs text-amber-300">{liveBrowser.error}</p>
                  ) : liveBrowser.kind === 'file' ? (
                    <pre className="p-sm rounded-lg border border-white/[0.08] bg-black/50 font-mono text-mono-xs text-dark-on-surface-variant overflow-auto max-h-[420px]">
                      {liveBrowser.text.slice(0, 15000)}
                    </pre>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {liveBrowser.entries.map((entry) => (
                        <button
                          key={entry.path}
                          type="button"
                          onClick={() => setDirPath(entry.path)}
                          className="px-sm py-xs rounded-lg text-left font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-white/[0.05] flex items-center justify-between gap-sm"
                        >
                          <span className="truncate">{entry.name}</span>
                          <span className="text-dark-primary uppercase text-[10px]">
                            {entry.type === 'dir' ? 'DIR' : 'FILE'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {rtab === 'agents' && (
            <>
              <div className="flex items-center justify-between">
                <span className="font-mono text-mono-xs text-sky-300 uppercase">Multi-Agent Team (5 Agents)</span>
                <button
                  type="button"
                  onClick={triggerSolvePipeline}
                  className="h-7 px-sm rounded-lg bg-white text-black font-mono text-mono-xs font-semibold hover:bg-white/90"
                >
                  {pipelineRunning ? 'Running…' : 'Run Pipeline'}
                </button>
              </div>
              <div className="flex flex-col gap-xs">
                {agents.map((ag) => (
                  <button
                    key={ag.id}
                    type="button"
                    onClick={() => setSelectedAgentId(ag.id)}
                    className={`p-sm rounded-lg text-left border transition-colors ${
                      ag.id === selectedAgentId
                        ? 'bg-white/[0.07] border-white/[0.16]'
                        : 'bg-white/[0.025] border-white/[0.06] hover:border-white/[0.14]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-xs">
                      <span className="font-label text-label-md text-dark-on-surface">{ag.name}</span>
                      <span
                        className={`px-xs py-0.5 rounded-sm border font-mono text-mono-xs ${
                          ag.state === 'Completed'
                            ? 'bg-emerald-400/10 text-emerald-300 border-emerald-400/30'
                            : ag.state === 'Working'
                              ? 'bg-sky-400/10 text-sky-300 border-sky-400/30'
                              : 'bg-white/[0.04] text-dark-on-surface-variant border-white/[0.08]'
                        }`}
                      >
                        {ag.state}
                      </span>
                    </div>
                    <p className="font-mono text-mono-xs text-dark-on-surface-variant mt-xs">{ag.role}</p>
                  </button>
                ))}
              </div>
              {activeAgent && (
                <div className="p-sm rounded-lg bg-white/[0.03] border border-white/[0.07] flex flex-col gap-xs">
                  <span className="font-mono text-mono-xs text-sky-300 uppercase">
                    Agent Findings: {activeAgent.name}
                  </span>
                  <p className="font-body text-body-md text-dark-on-surface-variant">{activeAgent.summary}</p>
                  <div className="flex flex-wrap gap-xs mt-xs">
                    {activeAgent.tools.map((t) => (
                      <span
                        key={t}
                        className="px-xs py-0.5 rounded-sm bg-white/[0.05] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-1 pt-sm border-t border-white/[0.07]">
                <span className="font-mono text-mono-xs text-sky-300 uppercase mb-1">
                  Test-First Verification Stages
                </span>
                {stages.map((st, idx) => (
                  <div
                    key={st.label}
                    className="flex items-center justify-between gap-sm px-sm py-xs rounded-lg bg-white/[0.025] border border-white/[0.06]"
                  >
                    <span className="font-mono text-mono-xs text-dark-on-surface truncate">
                      {idx + 1}. {st.label}
                    </span>
                    <span
                      className={`font-mono text-mono-xs uppercase shrink-0 ${
                        st.status === 'passed' ? 'text-emerald-300' : 'text-dark-on-surface-variant'
                      }`}
                    >
                      {st.status}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {rtab === 'devops' && (
            <>
              <span className="font-mono text-mono-xs text-sky-300 uppercase">Sandbox &amp; Execution</span>
              <div className="p-sm rounded-lg bg-white/[0.03] border border-white/[0.07] font-mono text-mono-xs flex flex-col gap-1">
                <div className="text-dark-on-surface-variant">
                  Repo: <span className="text-dark-on-surface">{bundle.id}</span>
                </div>
                <div className="text-dark-on-surface-variant">
                  Branch: <span className="text-dark-on-surface">{bundle.branch}</span>
                </div>
                <div className="text-dark-on-surface-variant">
                  Status: <span className="text-emerald-300">Sandbox Ready</span>
                </div>
              </div>
              <div className="p-sm rounded-lg bg-black/50 border border-white/[0.07] font-mono text-mono-xs text-dark-on-surface-variant flex flex-col gap-1 max-h-72 overflow-y-auto pp-scrollbar">
                {devopsLogs.map((l, idx) => (
                  <div key={idx}>{l}</div>
                ))}
              </div>
              <button
                type="button"
                onClick={triggerSolvePipeline}
                className="h-9 px-sm rounded-lg bg-white/[0.06] border border-white/[0.1] font-mono text-mono-xs text-dark-on-surface hover:border-white/[0.2]"
              >
                Run Verification Again
              </button>
            </>
          )}

          {rtab === 'diff' && (
            <>
              <div className="flex items-center justify-between gap-sm">
                <div>
                  <span className="font-mono text-mono-xs text-sky-300 uppercase block">
                    Patch Review (#{selectedIssue?.number || 1})
                  </span>
                  <span className="font-mono text-mono-xs text-dark-on-surface-variant">
                    {selectedIssue?.diffStats || 'Pending patch'}
                  </span>
                </div>
                <div className="flex items-center gap-xs">
                  {['unified', 'split'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDiffMode(m)}
                      className={`px-xs py-0.5 rounded-md font-mono text-mono-xs border ${
                        diffMode === m
                          ? 'bg-white/[0.1] border-white/[0.2] text-dark-on-surface'
                          : 'bg-white/[0.03] border-white/[0.08] text-dark-on-surface-variant'
                      }`}
                    >
                      {m === 'split' ? 'Side-by-Side' : 'Unified'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText((selectedIssue?.diff || []).join('\n')).catch(() => {});
                      setCopiedFlag('diff');
                      setTimeout(() => setCopiedFlag(''), 1200);
                    }}
                    className="px-xs py-0.5 rounded-md border border-white/[0.08] bg-white/[0.03] font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface"
                  >
                    {copiedFlag === 'diff' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              {diffMode === 'split' ? (
                <div className="grid grid-cols-2 gap-xs">
                  <div className="rounded-lg border border-white/[0.08] bg-black/50 p-xs overflow-x-auto flex flex-col gap-0.5">
                    <span className="font-mono text-mono-xs text-dark-on-surface-variant px-xs pb-xs border-b border-white/[0.07]">
                      Original
                    </span>
                    {(selectedIssue?.diff || [])
                      .filter((/** @type {string} */ l) => !l.startsWith('+') || l.startsWith('+++'))
                      .map((/** @type {string} */ l, /** @type {number} */ i) => (
                        <div
                          key={i}
                          className={`font-mono text-mono-xs whitespace-pre px-xs ${
                            l.startsWith('-') && !l.startsWith('---')
                              ? 'bg-rose-400/10 text-rose-300'
                              : 'text-dark-on-surface-variant'
                          }`}
                        >
                          {l}
                        </div>
                      ))}
                  </div>
                  <div className="rounded-lg border border-white/[0.08] bg-black/50 p-xs overflow-x-auto flex flex-col gap-0.5">
                    <span className="font-mono text-mono-xs text-emerald-300 px-xs pb-xs border-b border-white/[0.07]">
                      Modified
                    </span>
                    {(selectedIssue?.diff || [])
                      .filter((/** @type {string} */ l) => !l.startsWith('-') || l.startsWith('---'))
                      .map((/** @type {string} */ l, /** @type {number} */ i) => (
                        <div
                          key={i}
                          className={`font-mono text-mono-xs whitespace-pre px-xs ${
                            l.startsWith('+') && !l.startsWith('+++')
                              ? 'bg-emerald-400/10 text-emerald-300'
                              : 'text-dark-on-surface-variant'
                          }`}
                        >
                          {l}
                        </div>
                      ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-white/[0.08] bg-black/50 p-sm overflow-x-auto flex flex-col gap-0.5">
                  {(selectedIssue?.diff || ['// Select an issue to preview patch diff.']).map(
                    (/** @type {string} */ line, /** @type {number} */ i) => {
                      let cls = 'text-dark-on-surface-variant';
                      if (line.startsWith('+') && !line.startsWith('+++')) cls = 'bg-emerald-400/10 text-emerald-300';
                      else if (line.startsWith('-') && !line.startsWith('---')) cls = 'bg-rose-400/10 text-rose-300';
                      return (
                        <div key={i} className={`font-mono text-mono-xs whitespace-pre px-xs ${cls}`}>
                          {line}
                        </div>
                      );
                    },
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-xs">
                <button
                  type="button"
                  onClick={() => setPatchStatus('approved')}
                  className={`h-9 px-md rounded-lg font-label text-label-md border transition-colors ${
                    patchStatus === 'approved'
                      ? 'bg-dark-primary text-dark-on-primary border-dark-primary'
                      : 'bg-dark-primary/15 text-dark-primary border-dark-primary/40 hover:bg-dark-primary/25'
                  }`}
                >
                  {patchStatus === 'approved' ? '✓ Approved' : 'Approve Patch'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChatInput(`Modify patch for #${selectedIssue?.number || 1}: `);
                  }}
                  className="h-9 px-sm rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] font-label text-label-md text-dark-on-surface"
                >
                  Request Changes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPatchStatus('rejected');
                    setPrCreated(false);
                  }}
                  className="h-9 px-sm rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] font-label text-label-md text-dark-on-surface-variant"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (patchStatus !== 'approved') {
                      appendChat(ctx, 'assistant', 'Please **Approve Patch** in **Diff & PR** before creating a Pull Request.');
                      return;
                    }
                    setPrCreated(true);
                    appendChat(
                      ctx,
                      'assistant',
                      `Drafted Pull Request for **#${selectedIssue?.number || 1}** in **${bundle.id}**.`,
                    );
                  }}
                  className={`h-9 px-sm rounded-lg border font-label text-label-md ${
                    patchStatus === 'approved'
                      ? 'border-emerald-400/40 text-emerald-300 bg-emerald-400/10'
                      : 'border-white/[0.1] text-dark-on-surface-variant bg-white/[0.03]'
                  }`}
                >
                  {prCreated ? 'PR Drafted ✓' : 'Create GitHub PR'}
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
