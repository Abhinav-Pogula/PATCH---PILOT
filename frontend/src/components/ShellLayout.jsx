import { useState } from 'react';
import { PRACTICE_REPO_IDS } from '../data/demoRepos.js';
import { backendApi, getApiBaseUrl, repositoryName, setApiBaseUrl } from '../api.js';
import { pageHref } from '../navigation.js';

const NAV_ITEMS = [
  { key: 'repository', label: 'Repository Overview', code: '01' },
  { key: 'workspace', label: 'Developer Workspace', code: '02' },
  { key: 'review', label: 'Chat Review', code: '03' },
  { key: 'architecture', label: 'Architecture & Stack', code: '04' },
];

/**
 * Shared dark glassmorphic layout shell across repository, workspace, review, and architecture views.
 * @param {{
 *   activePage: string,
 *   repo: string,
 *   issue?: string,
 *   bundle: any,
 *   source: string,
 *   warning?: string | null,
 *   onRetry?: () => void,
 *   onSwitchRepo?: (repo: string) => void,
 *   onBackendUpdated?: () => void,
 *   headerActions?: any,
 *   rightPanel?: any,
 *   children?: any
 * }} props
 */
export default function ShellLayout({
  activePage,
  repo,
  issue = '',
  bundle,
  source,
  warning = null,
  onRetry = undefined,
  onSwitchRepo = undefined,
  onBackendUpdated = undefined,
  headerActions = null,
  rightPanel = null,
  children = null,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [customRepo, setCustomRepo] = useState('');
  const [switchError, setSwitchError] = useState('');
  const [backendModalOpen, setBackendModalOpen] = useState(false);
  const [apiInput, setApiInput] = useState(() => getApiBaseUrl());
  const [healthStatus, setHealthStatus] = useState('');

  const sourceBadge =
    source === 'backend+live' || source === 'backend'
      ? { label: 'Backend Connected', cls: 'bg-dark-primary/15 text-dark-primary border-dark-primary/30' }
      : source === 'live'
        ? { label: 'Live GitHub', cls: 'bg-dark-primary/15 text-dark-primary border-dark-primary/30' }
        : source === 'practice'
          ? { label: 'Practice Repo', cls: 'bg-sky-400/15 text-sky-300 border-sky-400/30' }
          : { label: 'Demo Preview', cls: 'bg-amber-400/15 text-amber-300 border-amber-400/30' };

  /** @param {string} urlValue */
  async function saveAndTestBackend(urlValue) {
    const clean = setApiBaseUrl(urlValue);
    setApiInput(clean);
    if (!clean) {
      setHealthStatus('Cleared backend URL (using direct GitHub + practice mode).');
      onBackendUpdated?.();
      return;
    }
    setHealthStatus('Testing /health…');
    try {
      const res = await backendApi.health();
      setHealthStatus(`Connected (${res.status || 'ok'})`);
      onBackendUpdated?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      setHealthStatus(`Could not reach ${clean}/health: ${msg}`);
    }
  }

  /** @param {any} e */
  function handleCustomSwitch(e) {
    e.preventDefault();
    const parsed = repositoryName(customRepo);
    if (!parsed) {
      setSwitchError('Enter owner/repo, a GitHub URL, or a practice repo name.');
      return;
    }
    setSwitchError('');
    setSwitcherOpen(false);
    setCustomRepo('');
    onSwitchRepo?.(parsed);
  }

  return (
    <div className="relative min-h-screen lg:h-[100dvh] lg:overflow-hidden flex bg-dark-surface text-dark-on-surface font-body antialiased selection:bg-dark-primary/30 selection:text-dark-on-surface overflow-x-hidden">
      {/* Atmospheric Dark Glassmorphic Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none bg-black overflow-hidden" aria-hidden="true">
        <div className="absolute -right-[10%] -top-[12%] w-[44%] h-[48%] rounded-full bg-[#38BDF8] opacity-[0.14] blur-[130px]" />
        <div className="absolute -right-[12%] top-[28%] w-[36%] h-[44%] rounded-full bg-[#10B981] opacity-[0.11] blur-[130px]" />
        <div className="absolute -left-[12%] -bottom-[14%] w-[40%] h-[42%] rounded-full bg-[#60A5FA] opacity-[0.09] blur-[130px]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,transparent_35%,rgba(0,0,0,0.68)_100%)]" />
      </div>

      {/* Collapsible Left Sidebar */}
      <aside
        id="pp-sidebar"
        className={`pp-sidebar-transition relative z-20 hidden lg:flex flex-col justify-between w-60 shrink-0 lg:h-full border-r border-white/[0.07] bg-white/[0.025] backdrop-blur-2xl p-md overflow-y-auto overflow-x-hidden pp-scrollbar ${
          sidebarOpen ? '' : 'pp-sidebar-collapsed'
        }`}
      >
        <div className="flex flex-col gap-lg min-w-[12.5rem]">
          <div className="flex items-center justify-between pb-sm border-b border-white/[0.06]">
            <a
              href="./index.html"
              className="flex flex-col gap-xs text-dark-on-surface hover:text-dark-primary transition-colors duration-state-change"
            >
              <span className="font-display text-display-xl-mobile leading-none text-dark-on-surface">
                PatchPilot<span className="text-dark-primary">.</span>
              </span>
              <span className="font-mono text-mono-xs text-dark-on-surface-variant tracking-widest uppercase">
                Repo Intelligence
              </span>
            </a>
          </div>

          <div className="px-sm py-xs flex flex-col gap-xs">
            <div className="flex items-center justify-between gap-xs">
              <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase tracking-wider">
                Analysed Repo
              </span>
              <button
                type="button"
                onClick={() => setSwitcherOpen(true)}
                className="font-mono text-mono-xs text-sky-400 hover:text-dark-on-surface transition-colors"
              >
                Switch
              </button>
            </div>
            <p className="font-display text-lg text-dark-on-surface truncate">{bundle?.id || repo}</p>
            <p className="font-mono text-mono-xs text-dark-on-surface-variant">
              branch: {bundle?.branch || 'main'} · {bundle?.visibility || 'public'}
            </p>
          </div>

          <nav className="flex flex-col gap-xs" aria-label="PatchPilot Sections">
            {NAV_ITEMS.map((item) => {
              const active = item.key === activePage;
              return (
                <a
                  key={item.key}
                  href={pageHref(item.key, repo, issue)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center justify-between px-md py-sm rounded-lg text-left border transition-colors duration-state-change ${
                    active
                      ? 'bg-white/[0.08] text-dark-on-surface border-white/[0.12]'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-white/[0.04] border-transparent'
                  }`}
                >
                  <span className="font-display text-base text-inherit">{item.label}</span>
                  <span className={`font-mono text-mono-xs ${active ? 'text-dark-primary' : 'text-dark-on-surface-variant'}`}>
                    {item.code}
                  </span>
                </a>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-xs pt-md border-t border-white/[0.06] min-w-[12.5rem]">
          <button
            type="button"
            onClick={() => setBackendModalOpen(true)}
            className="flex items-center justify-between px-md py-sm rounded-lg text-left text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-white/[0.04] transition-colors"
          >
            <span className="font-mono text-mono-xs">API Endpoint</span>
            <span className={`font-mono text-mono-xs ${backendApi.isConfigured() ? 'text-dark-primary' : 'text-dark-on-surface-variant'}`}>
              {backendApi.isConfigured() ? 'Wired' : 'Config'}
            </span>
          </button>
          <a
            href="./index.html"
            className="flex items-center justify-between px-md py-sm rounded-lg text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-white/[0.04] transition-colors duration-state-change"
          >
            <span className="font-label text-label-md">← Landing Page</span>
          </a>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 min-h-0">
        <header className="ws-glass-subtle relative z-30 flex flex-wrap items-center justify-between gap-sm px-md lg:px-lg py-2.5 border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-md min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-expanded={sidebarOpen}
              aria-controls="pp-sidebar"
              className="hidden lg:inline-flex items-center h-9 px-md rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-dark-on-surface-variant hover:text-dark-on-surface transition-colors shrink-0"
            >
              <span className="font-mono text-mono-xs uppercase tracking-wider">
                {sidebarOpen ? 'Hide Nav' : 'Show Nav'}
              </span>
            </button>

            <a
              href="./index.html"
              className="lg:hidden inline-flex items-center h-9 px-sm rounded-lg border border-white/[0.08] bg-white/[0.04] font-mono text-mono-xs text-dark-on-surface"
            >
              Home
            </a>

            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-sm flex-wrap">
                <h1 className="font-display text-2xl text-dark-on-surface truncate font-medium">
                  {bundle?.id || repo}
                </h1>
                <span className={`px-sm py-0.5 rounded-full border font-mono text-mono-xs uppercase ${sourceBadge.cls}`}>
                  {sourceBadge.label}
                </span>
              </div>
              {bundle?.url && (
                <a
                  href={typeof bundle.url === 'string' && bundle.url.startsWith('http') ? bundle.url : undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface transition-colors truncate"
                >
                  {bundle.url}
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-sm">
            {headerActions}
            <button
              type="button"
              onClick={() => setSwitcherOpen(true)}
              className="inline-flex items-center h-9 px-md rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] text-dark-on-surface font-label text-label-md transition-colors"
            >
              Switch Repo
            </button>
          </div>
        </header>

        {/* Mobile Section Nav */}
        <nav className="lg:hidden flex items-center gap-xs overflow-x-auto px-lg py-sm border-b border-white/[0.06] bg-white/[0.02]" aria-label="Mobile sections">
          {NAV_ITEMS.map((item) => {
            const active = item.key === activePage;
            return (
              <a
                key={item.key}
                href={pageHref(item.key, repo, issue)}
                className={`px-sm py-1.5 rounded-lg font-mono text-mono-xs whitespace-nowrap border ${
                  active
                    ? 'bg-dark-primary/15 border-dark-primary/40 text-dark-primary'
                    : 'bg-white/[0.03] border-white/[0.07] text-dark-on-surface-variant'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {warning && (
          <div className="mx-lg lg:mx-2xl mt-md px-md py-sm rounded-xl bg-amber-400/10 border border-amber-400/25 flex flex-wrap items-center justify-between gap-sm">
            <span className="font-mono text-mono-xs text-amber-200">{warning}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="px-sm py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] font-mono text-mono-xs text-dark-on-surface"
              >
                Retry Live GitHub
              </button>
            )}
          </div>
        )}

        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto pp-scrollbar">{children}</div>
      </div>

      {rightPanel}

      {/* Switch Repository Modal */}
      {switcherOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-md bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Switch Repository"
        >
          <div className="ws-popover w-full max-w-lg rounded-2xl border border-white/[0.14] p-lg flex flex-col gap-md">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono text-mono-xs text-dark-primary uppercase">Repository Switcher</span>
                <h2 className="font-display text-headline-md text-dark-on-surface">Open Any Repository</h2>
              </div>
              <button
                type="button"
                onClick={() => setSwitcherOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/[0.08] text-dark-on-surface-variant hover:text-dark-on-surface font-mono"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleCustomSwitch} className="flex items-center gap-xs">
              <input
                type="text"
                value={customRepo}
                onChange={(e) => setCustomRepo(e.target.value)}
                placeholder="owner/repository or GitHub URL"
                className="flex-1 h-10 px-md rounded-xl bg-white/[0.05] border border-white/[0.12] text-dark-on-surface placeholder:text-dark-on-surface-variant font-body text-body-md focus:outline-none focus:border-dark-primary"
              />
              <button
                type="submit"
                className="h-10 px-md rounded-xl bg-dark-primary hover:bg-reach-green text-dark-on-primary hover:text-dark-on-surface font-label text-label-md transition-colors"
              >
                Open
              </button>
            </form>
            {switchError && <p className="font-mono text-mono-xs text-amber-300">{switchError}</p>}

            <div className="flex flex-col gap-xs pt-sm border-t border-white/[0.08]">
              <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase">Featured Samples</span>
              <div className="flex flex-wrap gap-xs">
                {['vercel/next.js', 'fastapi/fastapi'].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onSwitchRepo?.(sample);
                    }}
                    className="px-sm py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] font-mono text-mono-xs text-dark-on-surface"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-xs pt-sm border-t border-white/[0.08]">
              <span className="font-mono text-mono-xs text-sky-400 uppercase">Bundled Practice Repos (toy-repos)</span>
              <div className="flex flex-wrap gap-xs">
                {PRACTICE_REPO_IDS.map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onSwitchRepo?.(pid);
                    }}
                    className="px-sm py-1.5 rounded-lg bg-sky-400/10 hover:bg-sky-400/20 border border-sky-400/25 font-mono text-mono-xs text-sky-200"
                  >
                    {pid.replace('practice/', '')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Backend API Endpoint Configuration Modal */}
      {backendModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-md bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Configure Backend API"
        >
          <div className="ws-popover w-full max-w-lg rounded-2xl border border-white/[0.14] p-lg flex flex-col gap-md">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono text-mono-xs text-dark-primary uppercase">Backend Service</span>
                <h2 className="font-display text-headline-md text-dark-on-surface">API Endpoint Settings</h2>
              </div>
              <button
                type="button"
                onClick={() => setBackendModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/[0.08] text-dark-on-surface-variant hover:text-dark-on-surface font-mono"
              >
                ×
              </button>
            </div>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              Connect the FastAPI backend to enable <code className="text-sky-300">/api/repo/*</code> and{' '}
              <code className="text-sky-300">/api/chat/*</code> endpoints. Leave blank to use direct GitHub + built-in practice repos.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveAndTestBackend(apiInput);
              }}
              className="flex items-center gap-xs"
            >
              <input
                type="url"
                value={apiInput}
                onChange={(e) => setApiInput(e.target.value)}
                placeholder="http://127.0.0.1:8000"
                className="flex-1 h-10 px-md rounded-xl bg-white/[0.05] border border-white/[0.12] text-dark-on-surface font-mono text-mono-xs focus:outline-none focus:border-dark-primary"
              />
              <button
                type="submit"
                className="h-10 px-md rounded-xl bg-dark-primary hover:bg-reach-green text-dark-on-primary font-label text-label-md transition-colors"
              >
                Save &amp; Test
              </button>
            </form>
            <div className="flex flex-wrap items-center gap-xs">
              <button
                type="button"
                onClick={() => saveAndTestBackend('http://127.0.0.1:8000')}
                className="px-sm py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] font-mono text-mono-xs text-sky-300"
              >
                Use http://127.0.0.1:8000
              </button>
              <button
                type="button"
                onClick={() => saveAndTestBackend('')}
                className="px-sm py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface-variant"
              >
                Reset to Static Mode
              </button>
            </div>
            {healthStatus && <p className="font-mono text-mono-xs text-dark-primary">{healthStatus}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
