import { buildLiveBundle, DEMO_REPOS, getFallbackBundle, PRACTICE_REPO_IDS } from './data/demoRepos.js';

const PRACTICE_SLUGS = new Set(PRACTICE_REPO_IDS.map((id) => id.replace('practice/', '')));

/**
 * Normalize a GitHub URL, `owner/repo` slug, or bundled practice repo slug.
 * @param {string} [value]
 * @returns {string | null}
 */
export function repositoryName(value = '') {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const bare = trimmed.replace(/^practice\//i, '').replace(/\/+$/, '').toLowerCase();
  if (PRACTICE_SLUGS.has(bare)) {
    return `practice/${bare}`;
  }

  const match = trimmed.match(
    /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([a-z\d-]+)\/([a-z\d._-]+)(?:\/.*|[?#].*)?$/i,
  );
  if (!match) return null;
  const name = match[2].replace(/\.git$/i, '');
  return name && !/^\.{1,2}$/.test(name) ? `${match[1]}/${name}` : null;
}

/**
 * @param {string} [repo]
 * @returns {boolean}
 */
export function isPracticeRepo(repo = '') {
  return repo.toLowerCase().startsWith('practice/');
}

/** @type {Map<string, Promise<any>>} */
const inFlight = new Map();

/**
 * Fetch a GitHub REST API repository resource with 60s tab cache.
 * @param {string} repo
 * @param {string} [path]
 * @returns {Promise<any>}
 */
export function readRepository(repo, path = '') {
  if (!repo || isPracticeRepo(repo)) {
    return Promise.resolve(null);
  }
  const key = 'patchpilot:github:' + repo + path;
  try {
    const raw = sessionStorage.getItem(key);
    const cached = raw ? JSON.parse(raw) : null;
    if (cached && Date.now() - cached.time < 60000) return Promise.resolve(cached.data);
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
  const existingReq = inFlight.get(key);
  if (existingReq) return existingReq;
  const request = fetch('https://api.github.com/repos/' + repo + path, {
    signal: AbortSignal.timeout(12000),
    headers: { Accept: 'application/vnd.github+json' },
  })
    .catch((error) => {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') {
        throw new Error('GitHub took too long to respond. Try again.');
      }
      throw new Error('Could not reach GitHub. Check your connection and try again.');
    })
    .then(async (response) => {
      if (!response.ok) {
        const message =
          response.status === 404
            ? 'This resource is empty, private, or unavailable on GitHub.'
            : [403, 429].includes(response.status)
              ? 'GitHub rate limit reached. Showing cached/demo workspace data where available.'
              : `GitHub returned an error (${response.status}).`;
        throw new Error(message);
      }
      const data = await response.json();
      try {
        sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), data }));
      } catch {
        /* Full cache is optional. */
      }
      return data;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
}

/**
 * Decode a base64 GitHub file payload.
 * @param {{ encoding?: string, content?: string } | null | undefined} file
 * @returns {string | null}
 */
export function fileText(file) {
  if (!file || file.encoding !== 'base64' || !file.content) return null;
  const clean = file.content.replace(/\s+/g, '');
  return new TextDecoder().decode(Uint8Array.from(atob(clean), (c) => c.charCodeAt(0)));
}

/**
 * Load repository bundle from backend (when configured), live GitHub API, practice repo, or demo fallback.
 * @param {string} repo
 * @returns {Promise<{ source: string, warning: string | null, bundle: any }>}
 */
export async function loadRepositoryBundle(repo) {
  if (!repo) {
    return { source: 'demo-fallback', warning: null, bundle: DEMO_REPOS['vercel/next.js'] };
  }

  const lower = repo.toLowerCase();
  if (isPracticeRepo(repo) && DEMO_REPOS[lower]) {
    return { source: 'practice', warning: null, bundle: DEMO_REPOS[lower] };
  }

  const repoUrl = `https://github.com/${repo}`;
  /** @type {any} */
  let backendOverview = null;
  /** @type {any[] | null} */
  let backendIssues = null;

  if (backendApi.isConfigured()) {
    const [ovRes, isRes] = await Promise.allSettled([
      backendApi.getOverview(repoUrl),
      backendApi.getIssues(repoUrl, 'all'),
    ]);
    if (ovRes.status === 'fulfilled') backendOverview = ovRes.value;
    if (isRes.status === 'fulfilled') backendIssues = isRes.value;
  }

  try {
    const meta = await readRepository(repo);
    if (!meta) throw new Error('Repository metadata unavailable.');
    const branch = meta.default_branch || 'main';
    const [langsRes, issuesRes, contentsRes, readmeRes, treeRes] = await Promise.allSettled([
      readRepository(repo, '/languages'),
      readRepository(repo, '/issues?state=open&sort=updated&per_page=30&page=1'),
      readRepository(repo, '/contents/'),
      readRepository(repo, '/readme'),
      readRepository(repo, `/git/trees/${encodeURIComponent(branch)}?recursive=1`),
    ]);

    const languages = langsRes.status === 'fulfilled' && langsRes.value ? langsRes.value : {};
    const issuesRaw = issuesRes.status === 'fulfilled' && Array.isArray(issuesRes.value) ? issuesRes.value : [];
    const contentsRaw = contentsRes.status === 'fulfilled' && Array.isArray(contentsRes.value) ? contentsRes.value : [];
    const readmeText = readmeRes.status === 'fulfilled' ? fileText(readmeRes.value) || '' : '';
    const treeEntries =
      treeRes.status === 'fulfilled' && Array.isArray(treeRes.value?.tree) ? treeRes.value.tree : [];

    let pkgJson = null;
    if (contentsRaw.some((f) => f.name === 'package.json')) {
      try {
        const pkgFile = await readRepository(repo, '/contents/package.json');
        const decoded = fileText(pkgFile);
        pkgJson = decoded ? JSON.parse(decoded) : null;
      } catch {
        pkgJson = null;
      }
    }

    const bundle = buildLiveBundle({
      repoName: repo,
      meta,
      languages,
      issuesRaw,
      contentsRaw,
      treeEntries,
      readmeText,
      pkgJson,
    });

    if (backendOverview) {
      bundle.commitSha = backendOverview.commit_sha || bundle.commitSha;
      bundle.supported = Boolean(backendOverview.supported);
      bundle.supportNote = backendOverview.support_note || bundle.supportNote;
      bundle.architecture.mermaid = backendOverview.architecture_mermaid || '';
      if (backendOverview.description) {
        bundle.overview.problemSolved = Array.isArray(backendOverview.description)
          ? backendOverview.description.slice(0, 2).join(' ')
          : String(backendOverview.description);
      }
      if (Array.isArray(backendOverview.tech_stack) && backendOverview.tech_stack.length) {
        bundle.techStack.backendStack = backendOverview.tech_stack;
      }
    }

    if (Array.isArray(backendIssues) && backendIssues.length && !bundle.issues.length) {
      bundle.issues = backendIssues.map((iss) => ({
        number: iss.number,
        title: iss.title,
        labels: iss.labels || [],
        url: iss.url,
        comments: iss.comments || 0,
        createdAt: iss.created_at,
        body: iss.body || '',
        summary: (iss.body || iss.title).slice(0, 180),
        state: 'open',
        difficulty: (iss.labels || []).some((/** @type {string} */ l) => l.toLowerCase().includes('good first'))
          ? 'Easy'
          : 'Medium',
        category: 'all',
        files: [],
        dependencies: [],
        plan: [],
        diff: [],
        threadComments: [],
      }));
    }

    return { source: backendOverview ? 'backend+live' : 'live', warning: null, bundle };
  } catch (error) {
    if (backendOverview) {
      const base = getFallbackBundle(repo);
      base.commitSha = backendOverview.commit_sha || base.commitSha;
      if (backendOverview.stars != null) base.stars = Number(backendOverview.stars);
      base.supported = Boolean(backendOverview.supported);
      base.supportNote = backendOverview.support_note || base.supportNote;
      const descText = Array.isArray(backendOverview.description)
        ? backendOverview.description.join(' ')
        : String(backendOverview.description || '');
      if (descText) base.overview.description = descText;
      if (backendOverview.architecture_mermaid) {
        base.architecture.mermaid = backendOverview.architecture_mermaid;
      }
      if (Array.isArray(backendOverview.tech_stack) && backendOverview.tech_stack.length) {
        base.techStack.backendStack = backendOverview.tech_stack;
      }
      if (Array.isArray(backendIssues) && backendIssues.length) {
        base.issues = backendIssues.map((iss) => ({
          number: iss.number,
          title: iss.title,
          labels: iss.labels || [],
          url: iss.url,
          comments: iss.comments || 0,
          createdAt: iss.created_at,
          body: iss.body || '',
          summary: (iss.body || iss.title).slice(0, 180),
          state: 'open',
          difficulty: 'Medium',
          category: 'all',
          files: [],
          dependencies: [],
          plan: [],
          diff: [],
          threadComments: [],
        }));
      }
      return { source: 'backend', warning: null, bundle: base };
    }
    const fallback = getFallbackBundle(repo);
    const errMsg = error instanceof Error ? error.message : 'Unable to load live GitHub data; showing sample preview.';
    return {
      source: 'demo-fallback',
      warning: errMsg,
      bundle: fallback,
    };
  }
}

/**
 * Load details and discussion comments for a specific issue.
 * @param {string} repo
 * @param {string | number} number
 * @param {any} bundle
 * @returns {Promise<any>}
 */
export async function loadIssueDetail(repo, number, bundle) {
  const num = Number(number);
  if (!num) return null;

  const existing = bundle?.issues?.find((/** @type {any} */ i) => Number(i.number) === num);
  if (!repo || isPracticeRepo(repo)) {
    return existing || null;
  }

  try {
    const [issueRes, commentsRes] = await Promise.allSettled([
      readRepository(repo, `/issues/${num}`),
      readRepository(repo, `/issues/${num}/comments?per_page=30`),
    ]);
    if (issueRes.status !== 'fulfilled' || !issueRes.value) {
      if (backendApi.isConfigured()) {
        const bIssue = await backendApi.getIssue(`https://github.com/${repo}`, num);
        return {
          ...(existing || {}),
          number: bIssue.number,
          title: bIssue.title,
          labels: bIssue.labels || [],
          state: 'open',
          comments: bIssue.comments || 0,
          createdAt: bIssue.created_at,
          url: bIssue.url,
          body: bIssue.body || existing?.body || 'No description provided.',
          threadComments: [],
        };
      }
      return existing || null;
    }
    const issue = issueRes.value;
    const comments =
      commentsRes.status === 'fulfilled' && Array.isArray(commentsRes.value)
        ? commentsRes.value.map((/** @type {any} */ c) => ({
            id: c.id,
            author: c.user?.login || 'contributor',
            createdAt: c.created_at,
            body: c.body || '',
          }))
        : [];
    return {
      ...(existing || {}),
      number: issue.number,
      title: issue.title,
      labels: (issue.labels || []).map((/** @type {any} */ l) => (typeof l === 'string' ? l : l.name)),
      state: issue.state || 'open',
      author: issue.user?.login || 'contributor',
      comments: issue.comments || comments.length,
      createdAt: issue.created_at,
      url: issue.html_url,
      body: issue.body || existing?.body || 'No description provided on GitHub.',
      threadComments: comments,
    };
  } catch {
    return existing || null;
  }
}

/**
 * Load either a directory listing or a file's contents.
 * @param {string} repo
 * @param {string} [path]
 * @param {any} [bundle]
 * @returns {Promise<{ kind: 'dir' | 'file', path: string, entries: any[], text: string, modifiedText: string | null, htmlUrl: string | null }>}
 */
export async function loadDirectoryOrFile(repo, path = '', bundle = null) {
  if (isPracticeRepo(repo)) {
    /** @type {Record<string, any>} */
    const files = bundle?.files || {};
    if (path && files[path]) {
      const f = files[path];
      return {
        kind: 'file',
        path,
        entries: [],
        text: f.original.join('\n'),
        modifiedText: f.modified ? f.modified.join('\n') : null,
        htmlUrl: null,
      };
    }

    const prefix = path ? `${path.replace(/\/$/, '')}/` : '';
    /** @type {Map<string, { name: string, path: string, type: string }>} */
    const seen = new Map();
    Object.keys(files).forEach((fp) => {
      if (!fp.startsWith(prefix)) return;
      const rest = fp.slice(prefix.length);
      if (!rest) return;
      const slash = rest.indexOf('/');
      if (slash === -1) {
        seen.set(fp, { name: rest, path: fp, type: 'file' });
      } else {
        const dirName = rest.slice(0, slash);
        const dirFull = `${prefix}${dirName}`;
        if (!seen.has(dirFull)) {
          seen.set(dirFull, { name: dirName, path: dirFull, type: 'dir' });
        }
      }
    });

    const entries = Array.from(seen.values()).sort(
      (a, b) => Number(b.type === 'dir') - Number(a.type === 'dir') || a.name.localeCompare(b.name),
    );
    return { kind: 'dir', path, entries, text: '', modifiedText: null, htmlUrl: null };
  }

  const cleanPath = path ? '/contents/' + path.split('/').map(encodeURIComponent).join('/') : '/contents/';
  try {
    const data = await readRepository(repo, cleanPath);
    if (Array.isArray(data)) {
      const sorted = [...data].sort(
        (a, b) => Number(b.type === 'dir') - Number(a.type === 'dir') || a.name.localeCompare(b.name),
      );
      return { kind: 'dir', path, entries: sorted, text: '', modifiedText: null, htmlUrl: null };
    }
    return {
      kind: 'file',
      path: data?.path || path,
      entries: [],
      text: fileText(data) || 'Binary or inline preview unavailable.',
      modifiedText: null,
      htmlUrl: data?.html_url || null,
    };
  } catch (err) {
    /** @type {Record<string, any>} */
    const filesMap = bundle?.files || {};
    const demoFile = filesMap[path];
    if (demoFile) {
      return {
        kind: 'file',
        path,
        entries: [],
        text: demoFile.original.join('\n'),
        modifiedText: demoFile.modified ? demoFile.modified.join('\n') : null,
        htmlUrl: null,
      };
    }
    throw err;
  }
}

/* ============================================================================
 * BACKEND INTEGRATION ADAPTER (Matches backend/app/api/repo_routes.py & chat_routes.py)
 * Uses VITE_API_BASE_URL or localStorage 'patchpilot:api_base' (e.g. http://127.0.0.1:8000)
 * ========================================================================== */
const ENV_API_BASE = String(/** @type {any} */ (import.meta).env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const API_STORAGE_KEY = 'patchpilot:api_base';

export function getApiBaseUrl() {
  try {
    const saved = localStorage.getItem(API_STORAGE_KEY);
    if (saved !== null) return saved.trim().replace(/\/+$/, '');
  } catch {
    /* Storage optional */
  }
  return ENV_API_BASE;
}

/**
 * Persist or clear the backend API origin in localStorage.
 * @param {string} [url]
 * @returns {string}
 */
export function setApiBaseUrl(url = '') {
  const clean = url.trim().replace(/\/+$/, '');
  try {
    if (clean) localStorage.setItem(API_STORAGE_KEY, clean);
    else localStorage.removeItem(API_STORAGE_KEY);
  } catch {
    /* Storage optional */
  }
  return clean;
}

/**
 * @param {string} path
 * @param {RequestInit} [init]
 * @returns {Promise<any>}
 */
async function apiJson(path, init = {}) {
  const base = getApiBaseUrl();
  if (!base) throw new Error('Backend API URL is not configured.');
  const res = await fetch(`${base}${path}`, {
    signal: AbortSignal.timeout(20000),
    ...init,
  });
  if (!res.ok) {
    let detail = `Backend error (${res.status})`;
    try {
      const payload = await res.json();
      if (payload?.detail) detail = String(payload.detail);
    } catch {
      /* Ignore parse error */
    }
    throw new Error(detail);
  }
  return res.json();
}

export const backendApi = {
  get baseUrl() {
    return getApiBaseUrl();
  },
  isConfigured() {
    return Boolean(getApiBaseUrl());
  },
  health() {
    return apiJson('/health');
  },
  /** @param {string} repoUrl */
  getOverview(repoUrl) {
    return apiJson('/api/repo/overview?' + new URLSearchParams({ url: repoUrl }));
  },
  /**
   * @param {string} repoUrl
   * @param {string} [filter]
   */
  getIssues(repoUrl, filter = 'all') {
    return apiJson('/api/repo/issues?' + new URLSearchParams({ url: repoUrl, filter }));
  },
  /**
   * @param {string} repoUrl
   * @param {number | string} number
   */
  getIssue(repoUrl, number) {
    return apiJson(`/api/repo/issues/${encodeURIComponent(String(number))}?` + new URLSearchParams({ url: repoUrl }));
  },
  /** @param {{ repoUrl?: string, issueNumber?: number | null, localPath?: string }} params */
  startChat({ repoUrl = '', issueNumber = null, localPath = '' }) {
    return apiJson('/api/chat/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo_url: repoUrl, issue_number: issueNumber, local_path: localPath }),
    });
  },
  /** @param {string} chatId */
  getChat(chatId) {
    return apiJson(`/api/chat/${encodeURIComponent(chatId)}`);
  },
  /**
   * @param {string} chatId
   * @param {string} content
   */
  sendMessage(chatId, content) {
    return apiJson(`/api/chat/${encodeURIComponent(chatId)}/message`, {
      signal: AbortSignal.timeout(90000), // the model can take longer than the 20 s default
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
  },
  /**
   * @param {string} chatId
   * @param {number} [afterId]
   */
  getEvents(chatId, afterId = 0) {
    return apiJson(
      `/api/chat/${encodeURIComponent(chatId)}/events?` + new URLSearchParams({ after_id: String(afterId) }),
    );
  },
  /** "Solve it": start Graph 2 for a chat whose Explain is ready. @param {string} chatId */
  solve(chatId) {
    return apiJson('/api/jobs/solve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId }),
    });
  },
  /** @param {string} jobId */
  getJob(jobId) {
    return apiJson(`/api/jobs/${encodeURIComponent(jobId)}`);
  },
  /** @param {string} jobId */
  cancelJob(jobId) {
    return apiJson(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
  },
  /** Human approval. Only after this can the patch leave the system. @param {string} jobId */
  approveJob(jobId) {
    return apiJson(`/api/jobs/${encodeURIComponent(jobId)}/approve`, { method: 'POST' });
  },
  /** Download link for the approved patch file. @param {string} jobId */
  patchUrl(jobId) {
    return `${getApiBaseUrl()}/api/jobs/${encodeURIComponent(jobId)}/patch`;
  },
};

/** Backend path for a built-in practice repo (toy-repos/ sits next to backend/). @param {string} repo */
export function practiceLocalPath(repo) {
  return `../toy-repos/${repo.replace(/^practice\//i, '')}`;
}
