import { useEffect, useState } from 'react';
import { loadRepositoryBundle, repositoryName } from './api.js';
import ShellLayout from './components/ShellLayout.jsx';
import { pageHref } from './navigation.js';
import ArchitecturePage from './pages/ArchitecturePage.jsx';
import RepositoryPage from './pages/RepositoryPage.jsx';
import ReviewPage from './pages/ReviewPage.jsx';
import WorkspacePage from './pages/WorkspacePage.jsx';
import { PRACTICE_REPO_IDS } from './data/demoRepos.js';
import './App.css';

function currentPageKey() {
  const clean = location.pathname.replace(/\/+$/, '');
  const name = (clean.split('/').pop() || '').split('.')[0];
  if (['repository', 'workspace', 'review', 'architecture'].includes(name)) return name;
  return 'repository';
}

function RepoPickerScreen({ onPick }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  function submit(e) {
    e.preventDefault();
    const parsed = repositoryName(value);
    if (!parsed) {
      setError('Enter owner/repo, a GitHub URL, or a practice repo name.');
      return;
    }
    onPick(parsed);
  }

  return (
    <div className="min-h-screen bg-black text-dark-on-surface flex items-center justify-center p-lg relative overflow-hidden">
      <div className="fixed inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute -right-[10%] -top-[12%] w-[44%] h-[48%] rounded-full bg-[#38BDF8] opacity-[0.14] blur-[130px]" />
        <div className="absolute -left-[12%] -bottom-[14%] w-[40%] h-[42%] rounded-full bg-[#10B981] opacity-[0.12] blur-[130px]" />
      </div>
      <div className="ws-glass relative z-10 w-full max-w-xl rounded-2xl border border-white/[0.12] p-xl flex flex-col gap-lg">
        <div className="flex items-center justify-between">
          <a href="./index.html" className="font-display text-2xl text-dark-on-surface">
            PatchPilot<span className="text-dark-primary">.</span>
          </a>
          <a href="./index.html" className="font-mono text-mono-xs text-dark-primary hover:underline">
            ← Landing Hero
          </a>
        </div>
        <div>
          <h1 className="font-display text-4xl text-dark-on-surface font-medium">
            Choose a <em className="italic text-dark-primary font-normal">repository</em>
          </h1>
          <p className="font-display text-lg text-dark-on-surface-variant mt-xs">
            Enter a public GitHub repository or select a sample or practice repository below.
          </p>
        </div>
        <form onSubmit={submit} className="flex items-center gap-xs">
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="owner/repository or GitHub URL"
            className="flex-1 h-11 px-md rounded-xl bg-white/[0.05] border border-white/[0.12] text-dark-on-surface placeholder:text-dark-on-surface-variant font-body text-body-md focus:outline-none focus:border-dark-primary"
          />
          <button
            type="submit"
            className="h-11 px-lg rounded-xl bg-dark-primary hover:bg-reach-green text-dark-on-primary hover:text-dark-on-surface font-label text-label-md transition-colors"
          >
            Open
          </button>
        </form>
        {error && <p className="font-mono text-mono-xs text-amber-300">{error}</p>}
        <div className="flex flex-wrap gap-xs pt-sm border-t border-white/[0.08]">
          {['vercel/next.js', 'fastapi/fastapi', ...PRACTICE_REPO_IDS].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => onPick(item)}
              className="px-sm py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.09] font-mono text-mono-xs text-dark-on-surface"
            >
              {item.replace('practice/', '')}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const page = currentPageKey();
  const initialParams = new URLSearchParams(location.search);
  const initialRepo = repositoryName(initialParams.get('repo') || '');
  const initialIssue = initialParams.get('issue') || '';

  const [repo, setRepo] = useState(initialRepo);
  const [issue, setIssue] = useState(initialIssue);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({
    key: '',
    source: 'live',
    warning: /** @type {string | null} */ (null),
    bundle: /** @type {any} */ (null),
  });
  const [inspectorOpen, setInspectorOpen] = useState(page === 'workspace');
  const [activityOpen, setActivityOpen] = useState(false);

  useEffect(() => {
    const onPopState = () => {
      const p = new URLSearchParams(location.search);
      setRepo(repositoryName(p.get('repo') || ''));
      setIssue(p.get('issue') || '');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadKey = `${repo}#${attempt}`;
  const isLoading = Boolean(repo) && state.key !== loadKey;

  useEffect(() => {
    if (!repo) return undefined;
    let active = true;
    loadRepositoryBundle(repo).then((res) => {
      if (!active) return;
      setState({ key: loadKey, source: res.source, warning: res.warning, bundle: res.bundle });
    });
    return () => {
      active = false;
    };
  }, [repo, attempt, loadKey]);

  function navigateRepo(nextRepo) {
    const nextUrl = pageHref(page, nextRepo);
    history.pushState(null, '', nextUrl);
    setRepo(nextRepo);
    setIssue('');
  }

  function selectIssue(issueNumber) {
    const nextUrl = pageHref(page, repo, issueNumber);
    history.replaceState(null, '', nextUrl);
    setIssue(String(issueNumber));
  }

  if (!repo) {
    return <RepoPickerScreen onPick={navigateRepo} />;
  }

  if ((isLoading && !state.bundle) || !state.bundle) {
    return (
      <ShellLayout
        activePage={page}
        repo={repo}
        issue={issue}
        bundle={null}
        source="live"
        onSwitchRepo={navigateRepo}
        onBackendUpdated={() => setAttempt((n) => n + 1)}
      >
        <main className="flex-1 flex items-center justify-center p-2xl">
          <div className="pp-bento-card rounded-2xl border p-xl flex flex-col items-center gap-sm text-center max-w-md">
            <span className="w-3 h-3 rounded-full bg-dark-primary animate-pulse" />
            <h2 className="font-display text-headline-md text-dark-on-surface">Analyzing {repo}…</h2>
            <p className="font-mono text-mono-xs text-dark-on-surface-variant">
              Fetching repository metadata, languages, directory tree, and open issues.
            </p>
          </div>
        </main>
      </ShellLayout>
    );
  }

  const bundle = state.bundle;

  const workspaceHeaderActions =
    page === 'workspace' ? (
      <div className="relative flex items-center gap-xs">
        <button
          type="button"
          onClick={() => setActivityOpen((v) => !v)}
          aria-expanded={activityOpen}
          className="inline-flex items-center gap-xs h-9 px-sm rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] text-dark-on-surface transition-colors"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-dark-primary" />
          <span className="font-mono text-mono-xs">DevOps · Ready</span>
        </button>
        <button
          type="button"
          onClick={() => setInspectorOpen((v) => !v)}
          className="hidden lg:inline-flex items-center h-9 px-sm rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface"
        >
          {inspectorOpen ? 'Hide Inspector' : 'Show Inspector'}
        </button>

        {activityOpen && (
          <div
            role="dialog"
            aria-label="DevOps Activity"
            className="ws-popover absolute right-0 top-12 z-40 w-[330px] rounded-2xl border border-white/[0.12] p-md flex flex-col gap-sm"
          >
            <div className="flex items-center justify-between pb-xs border-b border-white/[0.06]">
              <span className="font-label text-label-md text-dark-on-surface">DevOps Activity</span>
              <button
                type="button"
                onClick={() => setActivityOpen(false)}
                className="w-6 h-6 rounded-full hover:bg-white/[0.08] font-mono text-mono-xs"
              >
                ×
              </button>
            </div>
            {[
              `Indexed ${bundle.id} (${bundle.branch})`,
              `Parsed ${bundle.techStack?.languages?.[0]?.name || 'source'} stack`,
              `Loaded ${bundle.issues?.length || 0} open issues`,
              'Inspector & patch review ready',
            ].map((step) => (
              <div key={step} className="flex items-center gap-xs px-sm py-xs rounded-lg bg-white/[0.03]">
                <span className="text-dark-primary font-mono text-mono-xs">✓</span>
                <span className="font-body text-body-md text-dark-on-surface text-sm truncate">{step}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    ) : page === 'architecture' ? (
      <a
        href={pageHref('workspace', repo, issue)}
        className="inline-flex items-center justify-center h-9 px-md rounded-full bg-dark-primary hover:bg-reach-green text-dark-on-primary hover:text-dark-on-surface font-label text-label-md transition-colors"
      >
        Open Workspace
      </a>
    ) : null;

  return (
    <ShellLayout
      activePage={page}
      repo={repo}
      issue={issue}
      bundle={bundle}
      source={state.source}
      warning={state.warning}
      onRetry={() => setAttempt((n) => n + 1)}
      onSwitchRepo={navigateRepo}
      onBackendUpdated={() => setAttempt((n) => n + 1)}
      headerActions={workspaceHeaderActions}
    >
      {page === 'workspace' ? (
        <WorkspacePage
          key={bundle.id}
          repo={repo}
          bundle={bundle}
          initialIssueNumber={issue}
          inspectorOpen={inspectorOpen}
          onToggleInspector={setInspectorOpen}
        />
      ) : page === 'review' ? (
        <ReviewPage
          key={`${bundle.id}#${issue}`}
          repo={repo}
          bundle={bundle}
          initialIssueNumber={issue}
          onSelectIssue={selectIssue}
        />
      ) : page === 'architecture' ? (
        <ArchitecturePage key={bundle.id} repo={repo} bundle={bundle} />
      ) : (
        <RepositoryPage key={bundle.id} repo={repo} bundle={bundle} />
      )}
    </ShellLayout>
  );
}
