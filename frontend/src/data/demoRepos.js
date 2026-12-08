export const PRACTICE_REPO_IDS = [
  'practice/py-calculator-bug',
  'practice/py-date-parser-bug',
  'practice/py-text-utils-bug',
  'practice/mern-todo-api-bug',
  'practice/mern-cart-total-bug',
];

const LANG_COLORS = [
  '#10B981',
  '#38BDF8',
  '#A78BFA',
  '#F59E0B',
  '#F472B6',
  '#94A3B8',
];

/** @type {Record<string, any>} */
export const DEMO_REPOS = {
  'vercel/next.js': {
    id: 'vercel/next.js',
    url: 'https://github.com/vercel/next.js',
    branch: 'canary',
    visibility: 'public',
    commitSha: '9f3c2a1d',
    supported: true,
    supportNote: 'JavaScript/TypeScript + pnpm test: supported',
    overview: {
      description:
        'The React Framework for the Web — enabling full-stack web applications with hybrid static & server rendering, React Server Components, and Rust-powered bundling.',
      problemSolved:
        'Eliminates complex SSR, routing, and bundler configuration while scaling from solo prototypes to global production apps.',
      readmeSummary:
        'Next.js provides file-system routing via the App Router, automatic code splitting, streaming SSR, and built-in image/font optimization.',
      features: [
        'App Router & React Server Components',
        'Turbopack Incremental Rust Bundler',
        'Zero-Config Edge & Node Middleware',
      ],
      installCmd: 'pnpm install && pnpm dev',
      stars: 128400,
      forks: 27300,
      contributors: 3142,
      license: 'MIT',
      activity: '142 commits / 7d',
      pushedAt: '2026-12-06T14:20:00Z',
      topics: ['react', 'nextjs', 'ssr', 'turbopack', 'typescript'],
    },
    issuesMeta: {
      total: 1842,
      goodFirst: 34,
      helpWanted: 89,
      bugs: 612,
      features: 428,
      bounties: 6,
    },
    issues: [
      {
        number: 74219,
        title: 'Preserve scroll position on parallel route soft navigation',
        category: 'good_first_issue',
        labels: ['good first issue', 'App Router'],
        difficulty: 'Easy',
        bounty: null,
        state: 'open',
        author: 'leerob',
        comments: 6,
        createdAt: '2026-12-05T10:15:00Z',
        url: 'https://github.com/vercel/next.js/issues/74219',
        summary:
          'Parallel route slots reset scrollTop to 0 during soft transitions when scroll={false} is omitted on nested <Link>.',
        body: 'When navigating inside a parallel route slot (@modal or @panel) using `<Link href="/dashboard/detail" scroll={false}>`, soft transitions reset `window.scrollY` back to 0 on mount of the new slot segment.',
        expected:
          'Window scroll position remains at the user’s current `scrollY` offset when `scroll={false}` or a parallel soft transition occurs.',
        current:
          '`ScrollAndFocusHandler` unconditionally invokes `window.scrollTo(0, 0)` on `segmentPath` updates.',
        rootCause:
          '`handleSoftNavigation` in `app-router.tsx` does not forward `isParallelSoftNav` to `LayoutRouterContext`, so `ScrollAndFocusHandler` treats every slot update as a full-page navigation.',
        files: [
          'packages/next/src/client/components/layout-router.tsx',
          'packages/next/src/client/components/app-router.tsx',
        ],
        dependencies: ['LayoutRouterContext', 'applyRouterStatePatchToTree', 'ScrollAndFocusHandler'],
        plan: [
          'Propagate `isParallelSoftNav` from `handleSoftNavigation` in `app-router.tsx`.',
          'Guard `window.scrollTo(0, 0)` in `ScrollAndFocusHandler` when `context?.isParallelSoftNav` is true.',
          'Add a Playwright regression test verifying `scrollY === 480` after slot navigation.',
        ],
        risks: 'Low risk: ensure hard navigations and `scroll={true}` top-level links still reset scroll to 0.',
        confidence: 0.91,
        diffStats: '+6 / -3 across 2 source files + 1 regression test',
        diff: [
          '--- a/packages/next/src/client/components/layout-router.tsx',
          '+++ b/packages/next/src/client/components/layout-router.tsx',
          '@@ -211,7 +211,7 @@ export function ScrollAndFocusHandler({ segmentPath, children }: Props) {',
          '-  const shouldScroll = useRef<boolean>(true);',
          '+  const shouldScroll = useRef<boolean>(scroll);',
          '   useEffect(() => {',
          '-    if (!shouldScroll.current) return;',
          '-    if (context && context.tree) {',
          '+    if (!shouldScroll.current || context?.isParallelSoftNav) return;',
          '+    if (context && context.tree && scroll) {',
          '       window.scrollTo(0, 0);',
          '     }',
          '--- a/packages/next/src/client/components/app-router.tsx',
          '+++ b/packages/next/src/client/components/app-router.tsx',
          '@@ -413,4 +413,5 @@ function handleSoftNavigation(action: NavigateAction, cacheNode: CacheNode) {',
          '   return {',
          '     tree: nextTree,',
          '+    isParallelSoftNav: isParallel && action.scroll === false,',
          '     cache: cacheNode,',
        ],
        threadComments: [
          { id: 1, author: 'timneutkens', createdAt: '2026-12-05T14:22:00Z', body: 'Reproduced on canary — `ScrollAndFocusHandler` triggers on every parallel slot mount.' },
          { id: 2, author: 'wyattjoh', createdAt: '2026-12-06T09:10:00Z', body: 'Passing `isParallelSoftNav` through `LayoutRouterContext` looks like the cleanest minimal patch.' },
        ],
      },
      {
        number: 74188,
        title: 'Turbopack: CSS Module composes fails with relative alias path',
        category: 'bug',
        labels: ['bug', 'Turbopack'],
        difficulty: 'Medium',
        bounty: '$250',
        state: 'open',
        author: 'sokra',
        comments: 4,
        createdAt: '2026-12-04T16:40:00Z',
        url: 'https://github.com/vercel/next.js/issues/74188',
        summary:
          'CSS Modules using `composes: btn from "@/styles/base.module.css"` fail resolution when tsconfig baseUrl is nested.',
        body: 'Using `composes: btn from "@/styles/base.module.css"` fails resolution when `tsconfig.json` defines a nested `baseUrl`.',
        expected: '`@/` alias resolves via `tsconfig.json` `paths` map.',
        current: 'Throws `Module not found: Can’t resolve "@/styles/base.module.css"`.',
        rootCause: '`resolve_css_composes` in `turbopack-css/src/process.rs` skips nested `baseUrl` prefix normalization.',
        files: ['turbopack/crates/turbopack-css/src/process.rs'],
        dependencies: ['load_tsconfig_paths', 'turbopack-ecmascript'],
        plan: [
          'Normalize `baseUrl` in `load_tsconfig_paths` prior to `resolve_alias`.',
          'Fallback to tsconfig path map before relative FS lookup.',
          'Add Rust unit test in `turbopack-css` covering nested `baseUrl` + `composes`.',
        ],
        risks: 'Moderate: verify no regression on monorepo workspaces with multiple `tsconfig.json` files.',
        confidence: 0.84,
        diffStats: '+4 / -1 across 1 Rust crate',
        diff: [
          '--- a/turbopack/crates/turbopack-css/src/process.rs',
          '+++ b/turbopack/crates/turbopack-css/src/process.rs',
          '@@ -109,3 +109,5 @@ pub async fn resolve_css_composes(origin: FileSystemPathVc, spec: &str) -> Resu',
          '-  let tsconfig = load_tsconfig_paths(origin).await?;',
          '+  let tsconfig = load_tsconfig_paths_normalized(origin).await?;',
          '   if let Some(mapped) = tsconfig.resolve_alias(spec) {',
        ],
        threadComments: [
          { id: 1, author: 'mischnic', createdAt: '2026-12-04T18:05:00Z', body: 'Confirmed in `turbopack-css/src/process.rs:109`.' },
        ],
      },
      {
        number: 74102,
        title: 'Add Server Action payload size warning in dev overlay',
        category: 'help_wanted',
        labels: ['feature', 'help wanted'],
        difficulty: 'Medium',
        bounty: null,
        state: 'open',
        author: 'timneutkens',
        comments: 3,
        createdAt: '2026-12-03T11:30:00Z',
        url: 'https://github.com/vercel/next.js/issues/74102',
        summary:
          'Surface an actionable dev-mode warning when Server Action serialized arguments exceed the 1MB default threshold.',
        body: 'Developers hitting the 1MB default Server Action body limit only see a generic 413 error without guidance on `experimental.serverActions.bodySizeLimit`.',
        expected: 'Structured dev overlay warning naming the action and `bodySizeLimit` config key.',
        current: 'Generic HTTP 413 failure with no developer hint.',
        rootCause: 'Missing byte-length check in `app-render.tsx` / `action-handler.ts` before invoking payload parser.',
        files: ['packages/next/src/server/app-render/app-render.tsx'],
        dependencies: ['action-handler.ts', 'dev-overlay'],
        plan: [
          'Measure serialized payload size in dev mode.',
          'Emit structured warning pointing to `experimental.serverActions.bodySizeLimit`.',
          'Add unit test asserting warning emission when payload > 1MB in dev.',
        ],
        risks: 'Low risk: gated strictly behind `process.env.NODE_ENV === "development"`.',
        confidence: 0.87,
        diffStats: '+9 / -0 across 1 file',
        diff: [
          '--- a/packages/next/src/server/app-render/app-render.tsx',
          '+++ b/packages/next/src/server/app-render/app-render.tsx',
          '@@ -122,2 +122,4 @@ export async function renderToHTMLOrFlight(req: NextRequest, res: NextResponse) {',
          '+  if (process.env.NODE_ENV === \'development\') warnIfOversizedAction(req);',
          '   const moduleMap = await loadClientReferenceManifest(ctx.page);',
        ],
        threadComments: [],
      },
    ],
    files: {
      'packages/next/src/client/components/layout-router.tsx': {
        lang: 'tsx',
        highlightLines: [215, 216, 217, 218],
        original: [
          '210 | export function ScrollAndFocusHandler({ segmentPath, children }: Props) {',
          '211 |   const context = useContext(LayoutRouterContext);',
          '212 |   const shouldScroll = useRef<boolean>(true);',
          '213 |   useEffect(() => {',
          '214 |     if (!shouldScroll.current) return;',
          '215 |     // BUG: parallel route soft transitions omit scrollOpt check',
          '216 |     if (context && context.tree) {',
          '217 |       window.scrollTo(0, 0);',
          '218 |     }',
          '219 |     shouldScroll.current = false;',
          '220 |   }, [segmentPath, context]);',
          '221 |   return <>{children}</>;',
          '222 | }',
        ],
        modified: [
          '210 | export function ScrollAndFocusHandler({ segmentPath, scroll = true, children }: Props) {',
          '211 |   const context = useContext(LayoutRouterContext);',
          '212 |   const shouldScroll = useRef<boolean>(scroll);',
          '213 |   useEffect(() => {',
          '214 |     if (!shouldScroll.current || context?.isParallelSoftNav) return;',
          '215 |     if (context && context.tree && scroll) {',
          '216 |       window.scrollTo(0, 0);',
          '217 |     }',
          '218 |     shouldScroll.current = false;',
          '219 |   }, [segmentPath, context, scroll]);',
          '220 |   return <>{children}</>;',
          '221 | }',
        ],
      },
      'packages/next/src/client/components/app-router.tsx': {
        lang: 'tsx',
        highlightLines: [414, 415, 416],
        original: [
          '410 | function handleSoftNavigation(action: NavigateAction, cacheNode: CacheNode) {',
          '411 |   const nextTree = applyRouterStatePatchToTree(action.treePatch);',
          '412 |   const isParallel = action.mutable.isParallelRoute ?? false;',
          '413 |   return {',
          '414 |     tree: nextTree,',
          '415 |     // Missing propagation of isParallelSoftNav flag',
          '416 |     cache: cacheNode,',
          '417 |     pushRef: { pendingPush: true, mpaNavigation: false }',
          '418 |   };',
          '419 | }',
        ],
        modified: [
          '410 | function handleSoftNavigation(action: NavigateAction, cacheNode: CacheNode) {',
          '411 |   const nextTree = applyRouterStatePatchToTree(action.treePatch);',
          '412 |   const isParallel = action.mutable.isParallelRoute ?? false;',
          '413 |   return {',
          '414 |     tree: nextTree,',
          '415 |     isParallelSoftNav: isParallel && action.scroll === false,',
          '416 |     cache: cacheNode,',
          '417 |     pushRef: { pendingPush: true, mpaNavigation: false }',
          '418 |   };',
          '419 | }',
        ],
      },
      'packages/next/src/server/app-render/app-render.tsx': {
        lang: 'tsx',
        highlightLines: [124, 125],
        original: [
          '120 | export async function renderToHTMLOrFlight(req: NextRequest, res: NextResponse) {',
          '121 |   const ctx = createAppRenderContext(req);',
          '122 |   const moduleMap = await loadClientReferenceManifest(ctx.page);',
          '123 |   // Stream React Server Components payload',
          '124 |   const stream = await renderToReadableStream(<AppTree ctx={ctx} />, moduleMap);',
          '125 |   return new Response(stream, { headers: { "content-type": "text/x-component" } });',
          '126 | }',
        ],
        modified: null,
      },
      'turbopack/crates/turbopack-css/src/process.rs': {
        lang: 'rust',
        highlightLines: [110, 111],
        original: [
          '108 | pub async fn resolve_css_composes(origin: FileSystemPathVc, spec: &str) -> Result<CssAssetVc> {',
          '109 |   let tsconfig = load_tsconfig_paths(origin).await?;',
          '110 |   if let Some(mapped) = tsconfig.resolve_alias(spec) {',
          '111 |     return Ok(mapped);',
          '112 |   }',
          '113 |   resolve_relative_css(origin, spec).await',
          '114 | }',
        ],
        modified: null,
      },
    },
    architecture: {
      runtimeLabel: 'Node 20 + Rust',
      locLabel: '412k LOC',
      totalLatency: '11.8ms',
      packagesCount: '12 Audited',
      workflow: ['01 Edge Ingress', '02 App Router', '03 RSC Stream', '04 Turbopack & Cache'],
      directories: [
        { path: 'packages/next/src/client/components/', role: 'App & Layout Routers' },
        { path: 'packages/next/src/server/app-render/', role: 'RSC Flight & Actions' },
        { path: 'turbopack/crates/turbopack-core/', role: 'Incremental Rust Graph' },
      ],
      folderBreakdown: [
        {
          path: '(root)',
          role: 'Monorepo workspace configuration, lockfiles, and build scripts.',
          files: [
            { name: 'package.json', path: 'package.json', role: 'Workspace scripts (dev, build, test-unit, test-e2e) and dependencies.' },
            { name: 'pnpm-workspace.yaml', path: 'pnpm-workspace.yaml', role: 'Defines workspace package globs across packages/* and turbopack/*.' },
            { name: 'tsconfig.json', path: 'tsconfig.json', role: 'Base TypeScript compiler options and path aliases.' },
          ],
        },
        {
          path: 'packages/next/src/client/components',
          role: 'Client-side App Router state, parallel slots, and scroll management.',
          files: [
            { name: 'app-router.tsx', path: 'packages/next/src/client/components/app-router.tsx', role: 'Coordinates soft navigation, router reducer patches, and cache nodes.' },
            { name: 'layout-router.tsx', path: 'packages/next/src/client/components/layout-router.tsx', role: 'Renders nested parallel route slots and handles ScrollAndFocusHandler.' },
          ],
        },
        {
          path: 'packages/next/src/server/app-render',
          role: 'Server-side React Server Component streaming and Server Action dispatch.',
          files: [
            { name: 'app-render.tsx', path: 'packages/next/src/server/app-render/app-render.tsx', role: 'Streams RSC Flight payloads and handles HTML SSR boundaries.' },
            { name: 'action-handler.ts', path: 'packages/next/src/server/app-render/action-handler.ts', role: 'Parses and validates Server Action payloads.' },
          ],
        },
        {
          path: 'packages/next/src/server/web',
          role: 'Edge middleware runtime adapter and WebFetch request/response bridge.',
          files: [
            { name: 'adapter.ts', path: 'packages/next/src/server/web/adapter.ts', role: 'Intercepts incoming edge requests and applies middleware matchers.' },
          ],
        },
        {
          path: 'turbopack/crates/turbopack-css/src',
          role: 'Rust incremental CSS/CSS-Module resolver and compiler crate.',
          files: [
            { name: 'process.rs', path: 'turbopack/crates/turbopack-css/src/process.rs', role: 'Resolves CSS Module `composes` paths and tsconfig aliases.' },
          ],
        },
        {
          path: 'test/e2e/app-dir/parallel-routes',
          role: 'Playwright browser regression tests for parallel route navigation.',
          files: [
            { name: 'scroll-preserve.test.ts', path: 'test/e2e/app-dir/parallel-routes/scroll-preserve.test.ts', role: 'Verifies scrollY preservation across parallel slot soft navigation.' },
          ],
        },
      ],
      layers: ['All', 'Edge', 'Compute', 'Compiler', 'Telemetry'],
      nodes: [
        { id: 'edge', label: 'Edge Middleware', sub: 'web/adapter.ts', role: 'API Route', kind: 'route', layer: 'Edge', x: 36, y: 125, w: 152, h: 64, protocol: 'HTTP/3 · WebFetch', latency: '0.8ms', rps: '42k req/s', status: 'Healthy', path: 'packages/next/src/server/web/adapter.ts', deps: ['next-request.ts', 'spec-extension'], snippet: 'export async function adapter(opts) { return toResponse(await handler(req)); }', summary: 'Intercepts incoming requests at the edge, evaluates matchers, and forwards request headers.', inbound: ['CDN Ingress'], outbound: ['App Router Core'] },
        { id: 'router', label: 'App Router Core', sub: 'app-router.tsx', role: 'Core Module', kind: 'module', layer: 'Compute', x: 245, y: 48, w: 162, h: 66, protocol: 'React Flight IPC', latency: '2.1ms', rps: '28k req/s', status: 'Healthy', path: 'packages/next/src/client/components/app-router.tsx', deps: ['react', 'layout-router.tsx'], snippet: 'export function AppRouter({ initialState }) { return dispatchNavigate(action, cacheNode); }', summary: 'Manages nested layout segment trees, parallel route slots, and client-side soft navigation state.', inbound: ['Edge Middleware'], outbound: ['RSC Flight Stream', 'Turbopack Engine'] },
        { id: 'rsc', label: 'RSC Flight Stream', sub: 'app-render.tsx', role: 'RSC Stream', kind: 'route', layer: 'Compute', x: 245, y: 196, w: 162, h: 66, protocol: 'NDJSON Chunked', latency: '3.9ms', rps: '19k req/s', status: 'Healthy', path: 'packages/next/src/server/app-render/app-render.tsx', deps: ['react-server-dom', 'action-handler.ts'], snippet: 'const stream = await renderToReadableStream(<AppTree />, moduleMap);', summary: 'Streams serialized React Server Component payloads and suspends async boundaries progressively.', inbound: ['App Router Core'], outbound: ['Incremental Cache', 'OTel Collector'] },
        { id: 'turbopack', label: 'Turbopack Engine', sub: 'process.rs', role: 'Compiler', kind: 'compiler', layer: 'Compiler', x: 492, y: 48, w: 184, h: 66, protocol: 'Rust N-API FFI', latency: '1.4ms', rps: 'HMR 38ms', status: 'Healthy', path: 'turbopack/crates/turbopack-css/src/process.rs', deps: ['swc_core', 'tokio', 'turbo-tasks'], snippet: 'pub async fn resolve_css_composes(origin: FileSystemPathVc) -> Result<CssAssetVc>', summary: 'Incremental Rust bundler graph computing module chunks, CSS module resolution, and tree-shaking.', inbound: ['App Router Core'], outbound: ['Incremental Cache'] },
        { id: 'cache', label: 'Incremental Cache', sub: 'layout-router.tsx', role: 'State Store', kind: 'store', layer: 'Compiler', x: 492, y: 142, w: 184, h: 62, protocol: 'LRU + Tag Reval', latency: '0.4ms', rps: '96.4% Hit', status: 'Healthy', path: 'packages/next/src/client/components/layout-router.tsx', deps: ['fetch-cache.ts', 'tags-manifest'], snippet: 'if (!shouldScroll.current || context?.isParallelSoftNav) return;', summary: 'Stores segment cache entries, scroll state, and revalidation tags across soft navigations.', inbound: ['RSC Flight Stream', 'Turbopack Engine'], outbound: ['OTel Collector'] },
        { id: 'otel', label: 'OTel Collector', sub: 'trace/tracer.ts', role: 'Telemetry', kind: 'route', layer: 'Telemetry', x: 492, y: 232, w: 184, h: 62, protocol: 'OTLP / gRPC', latency: '0.3ms', rps: '100% Sampled', status: 'Healthy', path: 'packages/next/src/server/lib/trace/tracer.ts', deps: ['@opentelemetry/api', 'span-context'], snippet: 'tracer.trace(AppRenderSpan.getBodyResult, async (span) => fn());', summary: 'Captures span timings across middleware, server renders, and cache lookups without blocking the hot path.', inbound: ['RSC Flight Stream', 'Incremental Cache'], outbound: ['Metrics Sink'] },
      ],
      edges: [
        { from: 'edge', to: 'router', dashed: false, label: '0.8ms' },
        { from: 'router', to: 'rsc', dashed: true, label: 'Flight' },
        { from: 'router', to: 'turbopack', dashed: false, label: 'N-API' },
        { from: 'rsc', to: 'cache', dashed: true, label: 'Cache' },
        { from: 'turbopack', to: 'cache', dashed: false, label: 'Artifact' },
        { from: 'rsc', to: 'otel', dashed: true, label: 'Span' },
        { from: 'cache', to: 'otel', dashed: true, label: 'Metric' },
      ],
      dataflow: [
        { step: '01', title: 'Edge Ingress', nodeId: 'edge', metric: '0.8ms', detail: 'TLS termination, geo-headers & middleware matcher evaluation.' },
        { step: '02', title: 'Route Resolution', nodeId: 'router', metric: '2.1ms', detail: 'Segment tree diffing & parallel slot layout matching.' },
        { step: '03', title: 'RSC Flight Stream', nodeId: 'rsc', metric: '3.9ms', detail: 'Server Component execution & progressive chunk streaming.' },
        { step: '04', title: 'Cache & Bundle', nodeId: 'cache', metric: '1.8ms', detail: 'Tag-based cache lookup + Turbopack chunk manifest.' },
        { step: '05', title: 'OTel & Hydrate', nodeId: 'otel', metric: '3.2ms', detail: 'Span flush via OTLP/gRPC & selective client hydration.' },
      ],
    },
    techStack: {
      languages: [
        { name: 'TypeScript', pct: 64.2, files: '3,410 files', color: '#10B981', barClass: 'bg-dark-primary' },
        { name: 'Rust', pct: 21.8, files: '890 crates/rs', color: '#38BDF8', barClass: 'bg-sky-400' },
        { name: 'JavaScript', pct: 9.4, files: '512 files', color: '#F59E0B', barClass: 'bg-amber-400' },
        { name: 'CSS / MDX', pct: 4.6, files: '240 files', color: '#A1A1AA', barClass: 'bg-zinc-400' },
      ],
      categories: [
        { group: 'Frameworks', items: ['React 19', 'Next.js Core'] },
        { group: 'Runtime', items: ['Node.js 20+', 'Edge V8'] },
        { group: 'Testing', items: ['Playwright', 'Jest'] },
        { group: 'Build Tools', items: ['Turbopack', 'SWC'] },
      ],
      runtimes: [
        { name: 'Node.js 20.18', role: 'Primary Server', metric: '11ms cold start' },
        { name: 'Edge V8 Isolate', role: 'Middleware', metric: '0.8ms p50' },
        { name: 'Turbopack + SWC', role: 'Rust Bundler', metric: '38ms HMR' },
        { name: 'Playwright 1.49', role: 'E2E Matrix', metric: '48/48 green' },
      ],
      workflowPaths: [
        { label: 'Runtime Core', path: 'packages/next/src/' },
        { label: 'Rust Bundler', path: 'turbopack/crates/' },
        { label: 'E2E Verification', path: 'test/e2e/app-dir/' },
      ],
      stackCategories: ['All', 'Core', 'Build', 'Testing', 'Observability'],
      packages: [
        { name: 'react', version: 'v19.0.0-rc', category: 'Core', usage: '2,140 imports', share: '94% modules', license: 'MIT' },
        { name: 'turbopack-core', version: 'v0.14.2', category: 'Build', usage: '890 Rust files', share: 'Primary bundler', license: 'MPL-2.0' },
        { name: '@swc/core', version: 'v1.7.26', category: 'Build', usage: '412 transforms', share: '10x Babel', license: 'Apache-2.0' },
        { name: 'playwright', version: 'v1.49.0', category: 'Testing', usage: '312 specs', share: '91% E2E cov', license: 'Apache-2.0' },
        { name: '@opentelemetry/api', version: 'v1.9.0', category: 'Observability', usage: '148 spans', share: '100% traced', license: 'Apache-2.0' },
        { name: 'undici', version: 'v6.20.1', category: 'Core', usage: '96 fetch hooks', share: 'HTTP/1.1+2', license: 'MIT' },
      ],
      details: {
        TypeScript: 'Powers 64% of the framework core, router types, and server runtime APIs.',
        Rust: 'Drives Turbopack incremental bundling and SWC AST transforms for 10x faster builds.',
        'React 19': 'Provides Server Components, streaming Suspense boundaries, and Server Actions.',
        Playwright: 'Executes end-to-end browser verification across App Router and Pages Router suites.',
      },
    },
  },

  'fastapi/fastapi': {
    id: 'fastapi/fastapi',
    url: 'https://github.com/fastapi/fastapi',
    branch: 'master',
    visibility: 'public',
    commitSha: '4a7b11e2',
    supported: true,
    supportNote: 'Python + pytest: supported',
    overview: {
      description:
        'High-performance Python web framework for building APIs with standard type hints, automatic OpenAPI docs, and Pydantic validation.',
      problemSolved:
        'Removes boilerplate request parsing and API documentation drift while matching NodeJS and Go throughput.',
      readmeSummary:
        'Built on Starlette and Pydantic v2, FastAPI generates interactive Swagger UI and ReDoc schemas directly from Python type annotations.',
      features: [
        'Automatic OpenAPI 3.1 & JSON Schema',
        'Pydantic v2 Type Validation',
        'Async Dependency Injection System',
      ],
      installCmd: 'pip install -e ".[all]" && pytest',
      stars: 81200,
      forks: 6900,
      contributors: 742,
      license: 'MIT',
      activity: '38 commits / 7d',
      pushedAt: '2026-12-07T09:00:00Z',
      topics: ['python', 'fastapi', 'pydantic', 'openapi', 'asyncio'],
    },
    issuesMeta: {
      total: 418,
      goodFirst: 19,
      helpWanted: 42,
      bugs: 134,
      features: 118,
      bounties: 2,
    },
    issues: [
      {
        number: 12904,
        title: 'Support Annotated union discriminators in OpenAPI 3.1 schema',
        category: 'good_first_issue',
        labels: ['good first issue', 'OpenAPI'],
        difficulty: 'Easy',
        bounty: null,
        state: 'open',
        author: 'tiangolo',
        comments: 3,
        createdAt: '2026-12-04T12:00:00Z',
        url: 'https://github.com/fastapi/fastapi/issues/12904',
        summary:
          'Nested `Annotated[Union[...], Field(discriminator=...)]` omits discriminator mapping in generated schema.',
        body: 'When using `Annotated[Union[Cat, Dog], Field(discriminator="kind")]` inside nested models, the generated OpenAPI 3.1 schema omits the `discriminator.mapping` dictionary.',
        expected: 'Discriminator mapping keys appear in OpenAPI component schema.',
        current: 'Discriminator metadata is dropped during `get_model_definitions`.',
        rootCause: '`get_model_definitions` in `fastapi/openapi/utils.py` checks `FieldInfo` before unwrapping `Annotated` metadata.',
        files: ['fastapi/openapi/utils.py', 'fastapi/dependencies/utils.py'],
        dependencies: ['pydantic.json_schema', 'get_model_definitions'],
        plan: [
          'Unwrap `Annotated` metadata in `get_model_definitions`.',
          'Forward discriminator mapping to OpenAPI schema builder.',
          'Add pytest coverage under `tests/test_openapi_discriminator.py`.',
        ],
        risks: 'Low risk: additive metadata forwarding for OpenAPI 3.1.',
        confidence: 0.9,
        diffStats: '+8 / -2 across 1 file',
        diff: [
          '--- a/fastapi/openapi/utils.py',
          '+++ b/fastapi/openapi/utils.py',
          '@@ -312,3 +312,6 @@ def get_model_definitions(*, flat_models, model_name_map):',
          '+    if get_origin(annotation) is Annotated:',
          '+        annotation = unwrap_annotated_discriminator(annotation)',
          '     definitions = schema_generator.generate_definitions(inputs)',
        ],
        threadComments: [
          { id: 1, author: 'adriangb', createdAt: '2026-12-05T08:15:00Z', body: 'Happy to review a PR that handles `Annotated` unwrapping cleanly.' },
        ],
      },
      {
        number: 12871,
        title: 'Lifespan async context cleanup on WebSocket disconnect',
        category: 'bug',
        labels: ['bug', 'async'],
        difficulty: 'Medium',
        bounty: '$150',
        state: 'open',
        author: 'kludex',
        comments: 5,
        createdAt: '2026-12-02T15:30:00Z',
        url: 'https://github.com/fastapi/fastapi/issues/12871',
        summary:
          'Yield dependencies in WebSocket routes skip exception propagation when client closes abruptly.',
        body: 'Yield dependencies inside WebSocket handlers do not receive `WebSocketDisconnect` in their `except` block when the socket closes mid-stream.',
        expected: 'Yield dependency receives disconnect exception for clean teardown.',
        current: 'Exit stack closes silently without propagating exception.',
        rootCause: '`solve_dependencies` does not forward `WebSocketDisconnect` into the async exit stack.',
        files: ['fastapi/dependencies/utils.py'],
        dependencies: ['AsyncExitStack', 'solve_dependencies'],
        plan: [
          'Wrap WebSocket execution with exit stack exception forwarding.',
          'Add async pytest verifying `finally` & `except` teardown blocks.',
        ],
        risks: 'Moderate: ensure HTTP `HTTPException` cleanup semantics remain unchanged.',
        confidence: 0.85,
        diffStats: '+5 / -2 across 1 file',
        diff: [
          '--- a/fastapi/dependencies/utils.py',
          '+++ b/fastapi/dependencies/utils.py',
          '@@ -595,2 +595,4 @@ async def solve_dependencies(...):',
          '+    except WebSocketDisconnect as exc:',
          '+        await async_exit_stack.__aexit__(type(exc), exc, exc.__traceback__)',
        ],
        threadComments: [],
      },
    ],
    files: {
      'fastapi/openapi/utils.py': {
        lang: 'python',
        highlightLines: [312, 313, 314],
        original: [
          '310 | def get_model_definitions(*, flat_models, model_name_map):',
          '311 |     inputs = [(m, "validation", m.__pydantic_core_schema__) for m in flat_models]',
          '312 |     # BUG: Annotated metadata not unwrapped for discriminator mapping',
          '313 |     definitions = schema_generator.generate_definitions(inputs)',
          '314 |     return definitions',
        ],
        modified: [
          '310 | def get_model_definitions(*, flat_models, model_name_map):',
          '311 |     inputs = [(unwrap_annotated(m), "validation", m.__pydantic_core_schema__) for m in flat_models]',
          '312 |     definitions = schema_generator.generate_definitions(inputs)',
          '313 |     return merge_discriminator_mappings(definitions, flat_models)',
        ],
      },
      'fastapi/dependencies/utils.py': {
        lang: 'python',
        highlightLines: [593, 594],
        original: [
          '590 | async def solve_dependencies(request, dependant, async_exit_stack):',
          '591 |     values = {}',
          '592 |     for sub in dependant.dependencies:',
          '593 |         values[sub.name] = await solve_sub(sub, async_exit_stack)',
          '594 |     return values',
        ],
        modified: null,
      },
    },
    architecture: {
      runtimeLabel: 'Python 3.12',
      locLabel: '118k LOC',
      totalLatency: '9.4ms',
      packagesCount: '8 Audited',
      workflow: ['01 ASGI Request', '02 Route Match', '03 DI & Pydantic', '04 OpenAPI Schema'],
      directories: [
        { path: 'fastapi/routing.py', role: 'Endpoint & WebSocket Dispatch' },
        { path: 'fastapi/dependencies/', role: 'Async Dependency Solver' },
        { path: 'fastapi/openapi/', role: 'OpenAPI 3.1 Schema Gen' },
      ],
      folderBreakdown: [
        {
          path: '(root)',
          role: 'Python package configuration, dependencies, and project docs.',
          files: [
            { name: 'pyproject.toml', path: 'pyproject.toml', role: 'Build config, pytest settings, and Python dependency declarations.' },
            { name: 'README.md', path: 'README.md', role: 'Framework overview, installation, and quickstart examples.' },
          ],
        },
        {
          path: 'fastapi',
          role: 'Core FastAPI application, router, and Pydantic compatibility layer.',
          files: [
            { name: 'applications.py', path: 'fastapi/applications.py', role: 'Main FastAPI ASGI class and middleware/lifespan setup.' },
            { name: 'routing.py', path: 'fastapi/routing.py', role: 'APIRouter and APIRoute request/response lifecycle.' },
            { name: '_compat.py', path: 'fastapi/_compat.py', role: 'Pydantic v2 TypeAdapter validation compatibility bridge.' },
          ],
        },
        {
          path: 'fastapi/dependencies',
          role: 'Recursive async dependency injection graph solver.',
          files: [
            { name: 'utils.py', path: 'fastapi/dependencies/utils.py', role: 'Solves sub-dependencies and manages AsyncExitStack yield cleanup.' },
          ],
        },
        {
          path: 'fastapi/openapi',
          role: 'Automatic OpenAPI 3.1 JSON Schema generation from type hints.',
          files: [
            { name: 'utils.py', path: 'fastapi/openapi/utils.py', role: 'Builds OpenAPI paths, component schemas, and discriminator mappings.' },
          ],
        },
      ],
      layers: ['All', 'ASGI', 'Routing', 'Validation', 'OpenAPI'],
      nodes: [
        { id: 'asgi', label: 'applications.py', sub: 'FastAPI App', role: 'API Entry', kind: 'route', layer: 'ASGI', x: 36, y: 125, w: 152, h: 64, protocol: 'ASGI 3.0', latency: '0.6ms', rps: '38k req/s', status: 'Healthy', path: 'fastapi/applications.py', deps: ['starlette', 'routing.py'], snippet: 'async def __call__(self, scope, receive, send): await self.router(scope, receive, send)', summary: 'ASGI entrypoint delegating lifecycle & HTTP/WebSocket scopes to APIRouter.', inbound: ['Uvicorn'], outbound: ['routing.py'] },
        { id: 'router', label: 'routing.py', sub: 'APIRoute', role: 'Router', kind: 'route', layer: 'Routing', x: 245, y: 48, w: 162, h: 64, protocol: 'Starlette Route', latency: '1.2ms', rps: '34k req/s', status: 'Healthy', path: 'fastapi/routing.py', deps: ['dependencies/utils.py'], snippet: 'solved = await solve_dependencies(request, dependant, async_exit_stack)', summary: 'Matches endpoints, resolves dependency graphs, and serializes responses.', inbound: ['applications.py'], outbound: ['dependencies.py', 'openapi/utils.py'] },
        { id: 'di', label: 'dependencies.py', sub: 'AsyncExitStack', role: 'Core Module', kind: 'module', layer: 'Validation', x: 245, y: 196, w: 162, h: 64, protocol: 'Inspect + Async', latency: '2.4ms', rps: '29k req/s', status: 'Healthy', path: 'fastapi/dependencies/utils.py', deps: ['contextlib', 'pydantic'], snippet: 'async with AsyncExitStack() as stack: values[sub.name] = await solve_sub(sub)', summary: 'Builds and resolves nested dependency trees and yield context managers.', inbound: ['routing.py'], outbound: ['pydantic_v2'] },
        { id: 'pydantic', label: 'Pydantic v2', sub: '_compat.py', role: 'Validation', kind: 'compiler', layer: 'Validation', x: 492, y: 84, w: 184, h: 64, protocol: 'Rust Core FFI', latency: '0.3ms', rps: '120k val/s', status: 'Healthy', path: 'fastapi/_compat.py', deps: ['pydantic_core'], snippet: 'return ModelAdapter.validate_python(raw_payload)', summary: 'Rust-backed runtime type validation and JSON serialization.', inbound: ['dependencies.py'], outbound: ['openapi/utils.py'] },
        { id: 'openapi', label: 'openapi/utils.py', sub: 'OpenAPI 3.1', role: 'Schema Gen', kind: 'store', layer: 'OpenAPI', x: 492, y: 196, w: 184, h: 64, protocol: 'JSON Schema', latency: '4.9ms', rps: 'Cached', status: 'Healthy', path: 'fastapi/openapi/utils.py', deps: ['json_schema'], snippet: 'def get_model_definitions(*, flat_models, model_name_map): ...', summary: 'Generates OpenAPI 3.1 specifications directly from route signatures.', inbound: ['routing.py', 'Pydantic v2'], outbound: ['Swagger UI'] },
      ],
      edges: [
        { from: 'asgi', to: 'router', dashed: false, label: '0.6ms' },
        { from: 'router', to: 'di', dashed: true, label: 'Async DI' },
        { from: 'di', to: 'pydantic', dashed: false, label: 'Rust Val' },
        { from: 'router', to: 'openapi', dashed: true, label: 'Schema' },
        { from: 'pydantic', to: 'openapi', dashed: false, label: 'Defs' },
      ],
      dataflow: [
        { step: '01', title: 'ASGI Scope', nodeId: 'asgi', metric: '0.6ms', detail: 'Receive HTTP/WebSocket ASGI scope from Uvicorn.' },
        { step: '02', title: 'Route Match', nodeId: 'router', metric: '1.2ms', detail: 'Match path template and extract path/query params.' },
        { step: '03', title: 'Dependency Graph', nodeId: 'di', metric: '2.4ms', detail: 'Resolve sub-dependencies & async yield context managers.' },
        { step: '04', title: 'Pydantic v2', nodeId: 'pydantic', metric: '0.3ms', detail: 'Validate request payload using pydantic-core Rust engine.' },
        { step: '05', title: 'OpenAPI / Reply', nodeId: 'openapi', metric: '4.9ms', detail: 'Serialize JSON response and serve OpenAPI 3.1 docs.' },
      ],
    },
    techStack: {
      languages: [
        { name: 'Python', pct: 91.4, files: '620 files', color: '#10B981', barClass: 'bg-dark-primary' },
        { name: 'Shell / Docker', pct: 5.2, files: '38 files', color: '#38BDF8', barClass: 'bg-sky-400' },
        { name: 'Markdown', pct: 3.4, files: '112 files', color: '#A1A1AA', barClass: 'bg-zinc-400' },
      ],
      categories: [
        { group: 'Frameworks', items: ['FastAPI', 'Starlette'] },
        { group: 'Validation', items: ['Pydantic v2', 'Typing'] },
        { group: 'Testing', items: ['Pytest', 'HTTPX'] },
        { group: 'Runtime', items: ['Python 3.10+', 'Uvicorn'] },
      ],
      runtimes: [
        { name: 'Python 3.12', role: 'AsyncIO Loop', metric: 'uvloop ready' },
        { name: 'Pydantic Core', role: 'Rust Validator', metric: '0.3ms parse' },
        { name: 'Starlette', role: 'ASGI Toolkit', metric: 'HTTP + WS' },
        { name: 'Pytest 8.3', role: 'Test Suite', metric: '100% green' },
      ],
      workflowPaths: [
        { label: 'Core Router & DI', path: 'fastapi/' },
        { label: 'Async Test Suite', path: 'tests/' },
        { label: 'Docs & Examples', path: 'docs_src/' },
      ],
      stackCategories: ['All', 'Core', 'Validation', 'Testing'],
      packages: [
        { name: 'starlette', version: 'v0.41.3', category: 'Core', usage: '190 imports', share: 'ASGI core', license: 'BSD-3' },
        { name: 'pydantic', version: 'v2.10.3', category: 'Validation', usage: '240 schemas', share: 'Rust core', license: 'MIT' },
        { name: 'pytest', version: 'v8.3.4', category: 'Testing', usage: '1,420 specs', share: '98% cov', license: 'MIT' },
        { name: 'httpx', version: 'v0.28.1', category: 'Testing', usage: 'TestClient', share: 'Async HTTP', license: 'BSD-3' },
      ],
      details: {
        Python: 'Core framework logic, async dependency solver, and OpenAPI schema generation.',
        'Pydantic v2': 'Rust-backed data validation and serialization layer.',
        Pytest: 'Runs comprehensive async route, security, and OpenAPI regression tests.',
      },
    },
  },
};

function makePracticeRepo(slug, config) {
  const fullId = `practice/${slug}`;
  const extraPaths = Object.keys(config.files || {}).map((p) => ({ path: p, type: 'blob' }));
  const breakdown = buildFolderBreakdownFromPaths([
    { path: 'ISSUE.md', type: 'blob' },
    ...extraPaths,
  ]);
  const archWithBreakdown = {
    ...config.architecture,
    folderBreakdown: config.architecture.folderBreakdown || breakdown,
  };
  return {
    id: fullId,
    url: `local://toy-repos/${slug}`,
    branch: 'main',
    visibility: 'practice',
    commitSha: 'local-head',
    supported: true,
    supportNote: config.supportNote,
    overview: {
      description: config.description,
      problemSolved: config.problemSolved,
      readmeSummary: config.readmeSummary,
      features: config.features,
      installCmd: config.installCmd,
      stars: 12,
      forks: 4,
      contributors: 3,
      license: 'MIT',
      activity: 'Bundled practice repo',
      pushedAt: '2026-12-08T12:00:00Z',
      topics: config.topics,
    },
    issuesMeta: {
      total: 1,
      goodFirst: 1,
      helpWanted: 0,
      bugs: 1,
      features: 0,
      bounties: 0,
    },
    issues: [config.issue],
    files: config.files,
    architecture: archWithBreakdown,
    techStack: config.techStack,
  };
}

DEMO_REPOS['practice/py-calculator-bug'] = makePracticeRepo('py-calculator-bug', {
  supportNote: 'Python + pytest: supported (toy-repos/py-calculator-bug)',
  description: 'Bundled practice Python calculator package with arithmetic operations, statistics helpers, and pytest suite.',
  problemSolved: 'Clean sandbox target for practicing test-first bug reproduction and minimal diff verification.',
  readmeSummary: 'Contains `calculator/operations.py`, `calculator/stats.py`, and `tests/` for verifying `mean`, `median`, and `value_range`.',
  features: ['Pure Python statistics module', 'Pytest unit test suite', 'Reproducible even-length median bug'],
  installCmd: 'pytest',
  topics: ['python', 'pytest', 'practice-repo'],
  issue: {
    number: 1,
    title: 'median() returns the wrong value for lists with an even number of items',
    category: 'good_first_issue',
    labels: ['bug', 'good first issue'],
    difficulty: 'Easy',
    bounty: null,
    state: 'open',
    author: 'patchpilot-bot',
    comments: 1,
    createdAt: '2026-12-08T10:00:00Z',
    url: 'local://toy-repos/py-calculator-bug/ISSUE.md',
    summary: 'median([1, 2, 3, 4]) returns 3.0 instead of 2.5 because even-length lists are not averaged.',
    body: 'Calling `median([1, 2, 3, 4])` returns `3.0` instead of `2.5`. Odd-length lists work fine: `median([3, 1, 2])` returns `2.0`.',
    expected: '`2.5`. For an even number of values, the median should be the average of the two middle values.',
    current: 'Returns `float(ordered[len(ordered) // 2])` directly.',
    rootCause: '`calculator/stats.py:16-17` indexes only `ordered[mid]` without checking `len(ordered) % 2 == 0`.',
    files: ['calculator/stats.py', 'tests/test_stats.py'],
    dependencies: ['sorted()', 'calculator.stats.median'],
    plan: [
      'Check if `len(ordered) % 2 == 0` in `calculator/stats.py`.',
      'Return `(ordered[mid - 1] + ordered[mid]) / 2` for even lengths.',
      'Add regression test `test_median_even_length` in `tests/test_stats.py`.',
    ],
    risks: 'Low risk: odd-length behavior remains identical.',
    confidence: 0.98,
    diffStats: '+3 / -1 across 1 file',
    diff: [
      '--- a/calculator/stats.py',
      '+++ b/calculator/stats.py',
      '@@ -15,3 +15,5 @@ def median(values: list[float]) -> float:',
      '     ordered = sorted(values)',
      '     mid = len(ordered) // 2',
      '+    if len(ordered) % 2 == 0:',
      '+        return (ordered[mid - 1] + ordered[mid]) / 2',
      '     return float(ordered[mid])',
    ],
    threadComments: [
      { id: 1, author: 'maintainer', createdAt: '2026-12-08T10:30:00Z', body: 'Great starter issue — verify both odd and even lists in `tests/test_stats.py`.' },
    ],
  },
  files: {
    'calculator/stats.py': {
      lang: 'python',
      highlightLines: [15, 16, 17],
      original: [
        '11 | def median(values: list[float]) -> float:',
        '12 |     """Return the middle value of the sorted list. Raises ValueError on an empty list."""',
        '13 |     if not values:',
        '14 |         raise ValueError("median() needs at least one value")',
        '15 |     ordered = sorted(values)',
        '16 |     mid = len(ordered) // 2',
        '17 |     return float(ordered[mid])',
      ],
      modified: [
        '11 | def median(values: list[float]) -> float:',
        '12 |     """Return the middle value of the sorted list. Raises ValueError on an empty list."""',
        '13 |     if not values:',
        '14 |         raise ValueError("median() needs at least one value")',
        '15 |     ordered = sorted(values)',
        '16 |     mid = len(ordered) // 2',
        '17 |     if len(ordered) % 2 == 0:',
        '18 |         return (ordered[mid - 1] + ordered[mid]) / 2',
        '19 |     return float(ordered[mid])',
      ],
    },
    'tests/test_stats.py': {
      lang: 'python',
      highlightLines: [1, 2, 3],
      original: [
        '1 | from calculator.stats import mean, median, value_range',
        '2 | def test_median_odd():',
        '3 |     assert median([3, 1, 2]) == 2.0',
      ],
      modified: null,
    },
  },
  architecture: {
    runtimeLabel: 'Python 3.12',
    locLabel: '180 LOC',
    totalLatency: '0.4ms',
    packagesCount: '2 Audited',
    workflow: ['01 Input List', '02 operations.py', '03 stats.py', '04 pytest'],
    directories: [
      { path: 'calculator/stats.py', role: 'Mean, Median & Range' },
      { path: 'calculator/operations.py', role: 'Arithmetic Core' },
      { path: 'tests/', role: 'Pytest Suite' },
    ],
    layers: ['All', 'Core', 'Tests'],
    nodes: [
      { id: 'ops', label: 'operations.py', sub: 'Arithmetic', role: 'Core Module', kind: 'module', layer: 'Core', x: 60, y: 110, w: 160, h: 62, protocol: 'Python Call', latency: '0.1ms', rps: 'Local', status: 'Healthy', path: 'calculator/operations.py', deps: [], snippet: 'def add(a, b): return a + b', summary: 'Basic arithmetic functions.', inbound: [], outbound: ['stats.py'] },
      { id: 'stats', label: 'stats.py', sub: 'median()', role: 'Core Module', kind: 'module', layer: 'Core', x: 280, y: 110, w: 160, h: 62, protocol: 'Python Call', latency: '0.2ms', rps: 'Local', status: 'Healthy', path: 'calculator/stats.py', deps: ['sorted'], snippet: 'mid = len(ordered) // 2', summary: 'Computes mean, median, and value_range over lists.', inbound: ['operations.py'], outbound: ['test_stats.py'] },
      { id: 'tests', label: 'test_stats.py', sub: 'pytest', role: 'Test Suite', kind: 'route', layer: 'Tests', x: 500, y: 110, w: 160, h: 62, protocol: 'Pytest', latency: '0.1ms', rps: 'Local', status: 'Healthy', path: 'tests/test_stats.py', deps: ['pytest'], snippet: 'assert median([3, 1, 2]) == 2.0', summary: 'Verifies statistical helper invariants.', inbound: ['stats.py'], outbound: [] },
    ],
    edges: [
      { from: 'ops', to: 'stats', dashed: false, label: 'import' },
      { from: 'stats', to: 'tests', dashed: true, label: 'assert' },
    ],
    dataflow: [
      { step: '01', title: 'List Input', nodeId: 'ops', metric: '0.1ms', detail: 'Validate non-empty numeric sequence.' },
      { step: '02', title: 'Sort & Slice', nodeId: 'stats', metric: '0.2ms', detail: 'Sort values and compute midpoint average.' },
      { step: '03', title: 'Pytest Verify', nodeId: 'tests', metric: '0.1ms', detail: 'Assert odd & even list invariants.' },
    ],
  },
  techStack: {
    languages: [{ name: 'Python', pct: 100, files: '6 files', color: '#10B981', barClass: 'bg-dark-primary' }],
    categories: [
      { group: 'Language', items: ['Python 3.12'] },
      { group: 'Testing', items: ['pytest'] },
    ],
    runtimes: [{ name: 'Python 3.12', role: 'Runtime', metric: 'stdlib only' }],
    workflowPaths: [
      { label: 'Package', path: 'calculator/' },
      { label: 'Tests', path: 'tests/' },
    ],
    stackCategories: ['All', 'Testing'],
    packages: [{ name: 'pytest', version: 'v8.x', category: 'Testing', usage: '2 test files', share: '100% test', license: 'MIT' }],
    details: { Python: 'Pure Python package with zero runtime dependencies.' },
  },
});

DEMO_REPOS['practice/py-date-parser-bug'] = makePracticeRepo('py-date-parser-bug', {
  supportNote: 'Python + pytest: supported (toy-repos/py-date-parser-bug)',
  description: 'Date parsing, formatting, and duration utility practice repository.',
  problemSolved: 'Practice fixing DD/MM/YYYY vs MM/DD/YYYY date parsing bugs with pytest.',
  readmeSummary: 'Includes `date_parser/parse.py`, `duration.py`, `format.py`, and pytest verification.',
  features: ['Day-first slash date parsing', 'Duration formatting', 'Pytest suite'],
  installCmd: 'pytest',
  topics: ['python', 'datetime', 'pytest'],
  issue: {
    number: 1,
    title: 'parse_date() crashes on day-first dates like 25/12/2024',
    category: 'good_first_issue',
    labels: ['bug', 'good first issue'],
    difficulty: 'Easy',
    bounty: null,
    state: 'open',
    author: 'patchpilot-bot',
    comments: 1,
    createdAt: '2026-12-08T10:00:00Z',
    url: 'local://toy-repos/py-date-parser-bug/ISSUE.md',
    summary: 'Slash dates are parsed with `%m/%d/%Y` instead of `%d/%m/%Y`, causing ValueError on 25/12/2024.',
    body: '`parse_date("25/12/2024")` raises ValueError and `parse_date("05/01/2024")` swaps day and month.',
    expected: '`date(2024, 12, 25)` and `date(2024, 1, 5)` per DD/MM/YYYY docs.',
    current: 'Uses `%m/%d/%Y` format string.',
    rootCause: 'Format tuple in `date_parser/parse.py` lists `%m/%d/%Y` instead of `%d/%m/%Y`.',
    files: ['date_parser/parse.py', 'tests/test_parse.py'],
    dependencies: ['datetime.strptime'],
    plan: ['Replace `%m/%d/%Y` with `%d/%m/%Y` in `date_parser/parse.py`.', 'Add pytest for `25/12/2024` and `05/01/2024`.'],
    risks: 'Low risk.',
    confidence: 0.96,
    diffStats: '+1 / -1 across 1 file',
    diff: [
      '--- a/date_parser/parse.py',
      '+++ b/date_parser/parse.py',
      '@@ -8,1 +8,1 @@',
      '-    "%m/%d/%Y",',
      '+    "%d/%m/%Y",',
    ],
    threadComments: [],
  },
  files: {
    'date_parser/parse.py': {
      lang: 'python',
      highlightLines: [8],
      original: [
        '6  | FORMATS = (',
        '7  |     "%Y-%m-%d",',
        '8  |     "%m/%d/%Y",',
        '9  | )',
      ],
      modified: [
        '6  | FORMATS = (',
        '7  |     "%Y-%m-%d",',
        '8  |     "%d/%m/%Y",',
        '9  | )',
      ],
    },
  },
  architecture: DEMO_REPOS['practice/py-calculator-bug'].architecture,
  techStack: DEMO_REPOS['practice/py-calculator-bug'].techStack,
});

DEMO_REPOS['practice/py-text-utils-bug'] = makePracticeRepo('py-text-utils-bug', {
  supportNote: 'Python + pytest: supported (toy-repos/py-text-utils-bug)',
  description: 'Lightweight Python text utilities for word counting, slugifying, and truncating strings.',
  problemSolved: 'Practice fixing whitespace tokenization bugs.',
  readmeSummary: 'Contains `text_utils/counts.py`, `slugify.py`, `truncate.py`, and pytest tests.',
  features: ['Word counting', 'URL slugification', 'Smart truncation'],
  installCmd: 'pytest',
  topics: ['python', 'strings', 'pytest'],
  issue: {
    number: 1,
    title: 'word_count() counts too many words when there are extra spaces or newlines',
    category: 'good_first_issue',
    labels: ['bug', 'good first issue'],
    difficulty: 'Easy',
    bounty: null,
    state: 'open',
    author: 'patchpilot-bot',
    comments: 0,
    createdAt: '2026-12-08T10:00:00Z',
    url: 'local://toy-repos/py-text-utils-bug/ISSUE.md',
    summary: '`word_count("hello   world")` returns 4 and `word_count("hello\\nworld")` returns 1.',
    body: 'Extra spaces, tabs, and newlines should not inflate or merge word counts.',
    expected: 'Both return `2`.',
    current: 'Splits on single `" "` instead of `str.split()`.',
    rootCause: '`text_utils/counts.py` uses `.split(" ")` instead of `.split()`.',
    files: ['text_utils/counts.py'],
    dependencies: ['str.split'],
    plan: ['Use `text.split()` with no separator argument.', 'Add tests for tabs, multiple spaces, and newlines.'],
    risks: 'Low risk.',
    confidence: 0.97,
    diffStats: '+1 / -1 across 1 file',
    diff: [
      '--- a/text_utils/counts.py',
      '+++ b/text_utils/counts.py',
      '-    return len(text.split(" "))',
      '+    return len(text.split())',
    ],
    threadComments: [],
  },
  files: {
    'text_utils/counts.py': {
      lang: 'python',
      highlightLines: [4],
      original: ['1 | def word_count(text: str) -> int:', '2 |     if not text.strip():', '3 |         return 0', '4 |     return len(text.split(" "))'],
      modified: ['1 | def word_count(text: str) -> int:', '2 |     if not text.strip():', '3 |         return 0', '4 |     return len(text.split())'],
    },
  },
  architecture: DEMO_REPOS['practice/py-calculator-bug'].architecture,
  techStack: DEMO_REPOS['practice/py-calculator-bug'].techStack,
});

DEMO_REPOS['practice/mern-todo-api-bug'] = makePracticeRepo('mern-todo-api-bug', {
  supportNote: 'JavaScript + npm test: supported (toy-repos/mern-todo-api-bug)',
  description: 'Express REST API for todos with in-memory store, validation, and integration tests.',
  problemSolved: 'Practice fixing boolean falsy checks in Node/Express PATCH routes.',
  readmeSummary: 'Includes `src/app.js`, `src/validate.js`, `src/store/`, and `tests/todos.test.js`.',
  features: ['Express REST endpoints', 'Input validation', 'Automated test suite'],
  installCmd: 'npm test',
  topics: ['nodejs', 'express', 'javascript'],
  issue: {
    number: 1,
    title: 'Can’t mark a finished todo as not done again',
    category: 'good_first_issue',
    labels: ['bug', 'good first issue'],
    difficulty: 'Easy',
    bounty: null,
    state: 'open',
    author: 'patchpilot-bot',
    comments: 0,
    createdAt: '2026-12-08T10:00:00Z',
    url: 'local://toy-repos/mern-todo-api-bug/ISSUE.md',
    summary: 'PATCH /todos/<id> with {"done": false} returns 200 but leaves done: true.',
    body: 'After setting `done: true`, sending `{"done": false}` fails to update the stored todo.',
    expected: 'Todo should update to `done: false`.',
    current: 'Uses truthy check `if (req.body.done)` or `req.body.done || todo.done`.',
    rootCause: 'Falsy boolean `false` is ignored by `||` fallback during PATCH merge.',
    files: ['src/app.js', 'tests/todos.test.js'],
    dependencies: ['express.json'],
    plan: ['Check `typeof req.body.done === "boolean"` instead of truthiness.', 'Add regression test toggling `done` back to `false`.'],
    risks: 'Low risk.',
    confidence: 0.95,
    diffStats: '+1 / -1 across 1 file',
    diff: [
      '--- a/src/app.js',
      '+++ b/src/app.js',
      '-  const done = req.body.done || todo.done;',
      '+  const done = typeof req.body.done === "boolean" ? req.body.done : todo.done;',
    ],
    threadComments: [],
  },
  files: {
    'src/app.js': {
      lang: 'js',
      highlightLines: [24],
      original: ['22 | app.patch("/todos/:id", (req, res) => {', '23 |   const todo = store.get(req.params.id);', '24 |   const done = req.body.done || todo.done;', '25 |   res.json(store.update(todo.id, { done }));', '26 | });'],
      modified: ['22 | app.patch("/todos/:id", (req, res) => {', '23 |   const todo = store.get(req.params.id);', '24 |   const done = typeof req.body.done === "boolean" ? req.body.done : todo.done;', '25 |   res.json(store.update(todo.id, { done }));', '26 | });'],
    },
  },
  architecture: DEMO_REPOS['vercel/next.js'].architecture,
  techStack: {
    languages: [{ name: 'JavaScript', pct: 100, files: '5 files', color: '#F59E0B', barClass: 'bg-amber-400' }],
    categories: [{ group: 'Backend', items: ['Express'] }, { group: 'Runtime', items: ['Node.js'] }],
    runtimes: [{ name: 'Node.js', role: 'API Server', metric: 'npm test' }],
    workflowPaths: [{ label: 'Source', path: 'src/' }, { label: 'Tests', path: 'tests/' }],
    stackCategories: ['All', 'Core'],
    packages: [{ name: 'express', version: 'v4.x', category: 'Core', usage: 'REST API', share: 'Router', license: 'MIT' }],
    details: { JavaScript: 'Express API with unit/integration tests.' },
  },
});

DEMO_REPOS['practice/mern-cart-total-bug'] = makePracticeRepo('mern-cart-total-bug', {
  supportNote: 'JavaScript + npm test: supported (toy-repos/mern-cart-total-bug)',
  description: 'Shopping cart calculation practice repo with discount & shipping logic.',
  problemSolved: 'Practice fixing percentage discount calculation bugs.',
  readmeSummary: 'Computes subtotal, percentage discount, and flat shipping fee.',
  features: ['Cart subtotal calculator', 'Discount logic', 'Unit tests'],
  installCmd: 'npm test',
  topics: ['javascript', 'ecommerce', 'testing'],
  issue: {
    number: 1,
    title: '10% discount takes off ₹10 instead of 10%',
    category: 'good_first_issue',
    labels: ['bug', 'good first issue'],
    difficulty: 'Easy',
    bounty: null,
    state: 'open',
    author: 'patchpilot-bot',
    comments: 0,
    createdAt: '2026-12-08T10:00:00Z',
    url: 'local://toy-repos/mern-cart-total-bug/ISSUE.md',
    summary: 'cartTotal(items, 10) subtracts flat 10 instead of 10% of subtotal.',
    body: 'On a ₹200 cart with ₹40 shipping, 10% off should yield ₹220, not ₹230.',
    expected: 'Subtotal * (1 - discount / 100) + shipping.',
    current: 'Subtracts `discount` directly from `subtotal`.',
    rootCause: 'Missing percentage conversion (`subtotal * discount / 100`).',
    files: ['src/cart.js'],
    dependencies: ['cartTotal'],
    plan: ['Compute `subtotal - (subtotal * discount) / 100`.', 'Add test verifying 10% discount on ₹200 cart.'],
    risks: 'Low risk.',
    confidence: 0.97,
    diffStats: '+1 / -1 across 1 file',
    diff: ['-  const discounted = subtotal - discount;', '+  const discounted = subtotal * (1 - discount / 100);'],
    threadComments: [],
  },
  files: {
    'src/cart.js': {
      lang: 'js',
      highlightLines: [5],
      original: ['3 | export function cartTotal(items, discount = 0) {', '4 |   const subtotal = items.reduce((s, i) => s + i.qty * i.price, 0);', '5 |   const discounted = subtotal - discount;', '6 |   return discounted + 40;', '7 | }'],
      modified: ['3 | export function cartTotal(items, discount = 0) {', '4 |   const subtotal = items.reduce((s, i) => s + i.qty * i.price, 0);', '5 |   const discounted = subtotal * (1 - discount / 100);', '6 |   return discounted + 40;', '7 | }'],
    },
  },
  architecture: DEMO_REPOS['practice/mern-todo-api-bug'].architecture,
  techStack: DEMO_REPOS['practice/mern-todo-api-bug'].techStack,
});

function inferCategory(labels = []) {
  const joined = labels.map((l) => l.toLowerCase()).join(' ');
  if (joined.includes('good first') || joined.includes('beginner') || joined.includes('first-timer')) return 'good_first_issue';
  if (joined.includes('bounty') || joined.includes('$')) return 'bounty';
  if (joined.includes('help wanted')) return 'help_wanted';
  if (joined.includes('bug')) return 'bug';
  return 'feature';
}

function makeFallbackIssueBody(issue) {
  const firstSentence = (issue.body || '').split(/\r?\n/).find((l) => l.trim().length > 15) || issue.title;
  return {
    number: issue.number,
    title: issue.title,
    category: inferCategory(issue.labels?.map((l) => l.name || l) || []),
    labels: (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name)),
    difficulty: (issue.labels || []).some((l) => String(l.name || l).toLowerCase().includes('good first')) ? 'Easy' : 'Medium',
    bounty: null,
    state: issue.state || 'open',
    author: issue.user?.login || 'contributor',
    comments: issue.comments || 0,
    createdAt: issue.created_at || new Date().toISOString(),
    url: issue.html_url || '',
    summary: firstSentence.slice(0, 180),
    body: issue.body || 'No issue description provided on GitHub.',
    expected: 'Connect the backend agent service to generate live expected/current analysis for this issue.',
    current: 'Live issue loaded from GitHub REST API.',
    rootCause: 'Awaiting backend Researcher Agent run (`POST /api/chat/start`).',
    files: [],
    dependencies: [],
    plan: [
      'Inspect the issue thread and linked files in the Code Explorer.',
      'Start the backend explanation workflow via `POST /api/chat/start` to trace root cause.',
    ],
    risks: 'Live GitHub preview — verification requires backend sandbox wiring.',
    confidence: 0.72,
    diffStats: 'Pending backend solve job',
    diff: ['// Connect backend Solve workflow to preview generated patch diffs.'],
    threadComments: [],
  };
}

export function describeFolderRole(folderPath) {
  const lower = folderPath.toLowerCase();
  if (lower === '(root)') return 'Top-level project configuration, manifests, documentation, and entry files.';
  if (/(\/|^)(tests?|__tests__|spec|e2e)(\/|$)/.test(lower)) return 'Automated unit, integration, and end-to-end verification tests.';
  if (/(\/|^)(api|routes?|controllers?|endpoints?)(\/|$)/.test(lower)) return 'HTTP/API route handlers, request validation, and endpoint dispatch.';
  if (/(\/|^)(components?|ui|views?|widgets?)(\/|$)/.test(lower)) return 'Reusable UI components and presentation primitives.';
  if (/(\/|^)(pages?|screens?|app)(\/|$)/.test(lower)) return 'Application screens, page entry points, and route layouts.';
  if (/(\/|^)(agents?|llm|prompts?|graph)(\/|$)/.test(lower)) return 'AI agent orchestration, reasoning prompts, and execution graphs.';
  if (/(\/|^)(db|database|models?|schemas?|store)(\/|$)/.test(lower)) return 'Persistence layer, data models, schemas, and state storage.';
  if (/(\/|^)(utils?|helpers?|lib|core|services?|src)(\/|$)/.test(lower)) return 'Core domain modules, shared utilities, and internal services.';
  if (/(\/|^)(docs?|examples?)(\/|$)/.test(lower)) return 'Project documentation, guides, and runnable examples.';
  if (/(\/|^)(\.github|ci|scripts?|docker)(\/|$)/.test(lower)) return 'CI/CD workflows, automation scripts, and container tooling.';
  return `Module directory containing ${folderPath.split('/').pop()} implementation files.`;
}

export function describeFileRole(filePath) {
  const name = filePath.split('/').pop().toLowerCase();
  const full = filePath.toLowerCase();
  if (name === 'readme.md') return 'Primary documentation explaining setup, usage, and architecture.';
  if (name === 'issue.md') return 'Bug report specification describing expected vs current behavior.';
  if (name === 'package.json') return 'Node/JS manifest defining dependencies, scripts, and package metadata.';
  if (name === 'pyproject.toml' || name === 'requirements.txt') return 'Python project configuration, build metadata, and dependencies.';
  if (name === 'dockerfile' || name.endsWith('.dockerfile')) return 'Container build recipe defining runtime environment and dependencies.';
  if (name.endsWith('.test.js') || name.endsWith('.test.ts') || name.startsWith('test_')) return 'Automated test cases verifying expected behavior and preventing regressions.';
  if (name === 'main.py' || name === 'app.py' || name === 'index.js' || name === 'main.jsx' || name === 'app.jsx') return 'Application entrypoint wiring routes, middleware, and startup.';
  if (name.includes('route') || name.includes('router')) return 'Defines navigation or API request routing and parameter dispatch.';
  if (name.includes('config') || name.endsWith('.json') || name.endsWith('.yml') || name.endsWith('.yaml')) return 'Configuration file governing build, lint, or runtime behavior.';
  if (name.endsWith('.css') || name.endsWith('.scss')) return 'Stylesheet defining visual tokens, layout rules, and animations.';
  if (name.endsWith('.md')) return 'Markdown documentation or specification note.';
  if (full.includes('/components/')) return 'UI component module encapsulating view state and interactions.';
  if (full.includes('/pages/')) return 'Page-level view module rendered for a specific route.';
  if (name.endsWith('.py')) return 'Python source module implementing domain logic or helpers.';
  if (name.endsWith('.ts') || name.endsWith('.tsx')) return 'TypeScript module providing typed application or UI logic.';
  if (name.endsWith('.js') || name.endsWith('.jsx')) return 'JavaScript module implementing application or runtime behavior.';
  if (name.endsWith('.rs')) return 'Rust source module for high-performance compilation or native execution.';
  return 'Repository source or asset file.';
}

export function buildFolderBreakdownFromPaths(entries = []) {
  const folderMap = new Map();
  const ensureFolder = (folder) => {
    if (!folderMap.has(folder)) {
      folderMap.set(folder, {
        path: folder,
        role: describeFolderRole(folder),
        files: [],
      });
    }
    return folderMap.get(folder);
  };

  for (const item of entries) {
    if (!item || !item.path) continue;
    if (item.type === 'tree' || item.type === 'dir') {
      if (!item.path.startsWith('.git')) ensureFolder(item.path);
      continue;
    }
    const parts = item.path.split('/');
    const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '(root)';
    if (folder.startsWith('.git')) continue;
    ensureFolder(folder).files.push({
      name: parts[parts.length - 1],
      path: item.path,
      role: item.role || describeFileRole(item.path),
      size: item.size || null,
    });
  }

  return Array.from(folderMap.values())
    .sort((a, b) => (a.path === '(root)' ? -1 : b.path === '(root)' ? 1 : a.path.localeCompare(b.path)))
    .slice(0, 60);
}

export function buildLiveBundle({ repoName, meta, languages, issuesRaw, contentsRaw, treeEntries, readmeText, pkgJson }) {
  const totalBytes = Object.values(languages || {}).reduce((acc, b) => acc + b, 0);
  const langEntries = totalBytes
    ? Object.entries(languages)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([name, bytes], i) => ({
          name,
          pct: Number(((bytes / totalBytes) * 100).toFixed(1)),
          files: `${Math.max(1, Math.round(bytes / 1024))} KB`,
          color: LANG_COLORS[i % LANG_COLORS.length],
          barClass: i === 0 ? 'bg-dark-primary' : i === 1 ? 'bg-sky-400' : i === 2 ? 'bg-amber-400' : 'bg-zinc-400',
        }))
    : [{ name: 'Unknown', pct: 100, files: '0 KB', color: '#10B981', barClass: 'bg-dark-primary' }];

  const cleanIssues = (issuesRaw || []).filter((i) => !i.pull_request).map(makeFallbackIssueBody);
  const effectiveTree = Array.isArray(treeEntries) && treeEntries.length
    ? treeEntries
    : (Array.isArray(contentsRaw) ? contentsRaw : []);

  const folderBreakdown = buildFolderBreakdownFromPaths(effectiveTree);

  const dirs = (Array.isArray(contentsRaw) ? contentsRaw : [])
    .filter((entry) => entry.type === 'dir' && !entry.name.startsWith('.'))
    .slice(0, 6);
  const rootFiles = (Array.isArray(contentsRaw) ? contentsRaw : [])
    .filter((entry) => entry.type === 'file')
    .slice(0, 6);

  // Pick representative files across folders so the architecture flow shows full-stack flow, not just folders
  const allBlobs = effectiveTree.filter((e) => e.type === 'blob' || e.type === 'file');
  const entryFile = allBlobs.find((f) => /(main|index|app|server|__init__)\.(ts|tsx|js|jsx|py)$/i.test(f.path)) || rootFiles[0];
  const routeFile = allBlobs.find((f) => /(route|router|api|endpoint|controller)/i.test(f.path)) || dirs[0];
  const coreFile = allBlobs.find((f) => /(core|service|utils?|lib|components?|models?)/i.test(f.path) && f.path !== entryFile?.path) || dirs[1];
  const configFile = allBlobs.find((f) => /(package\.json|pyproject\.toml|requirements\.txt|dockerfile|tsconfig)/i.test(f.path)) || rootFiles[1];
  const testFile = allBlobs.find((f) => /(test_|_test\.|\.test\.|\.spec\.|tests?\/)/i.test(f.path)) || dirs[2];

  const flowCandidates = [
    entryFile && { id: 'entry', label: entryFile.path.split('/').pop(), sub: entryFile.path, role: 'Entrypoint', kind: 'route', layer: 'Ingress', x: 36, y: 120, w: 160, h: 64 },
    routeFile && { id: 'routing', label: routeFile.path.split('/').pop(), sub: routeFile.path, role: 'Routing / API', kind: 'route', layer: 'Routing', x: 256, y: 48, w: 168, h: 64 },
    coreFile && { id: 'core', label: coreFile.path.split('/').pop(), sub: coreFile.path, role: 'Core Module', kind: 'module', layer: 'Core', x: 256, y: 188, w: 168, h: 64 },
    configFile && { id: 'config', label: configFile.path.split('/').pop(), sub: configFile.path, role: 'Manifest / Config', kind: 'compiler', layer: 'Config', x: 492, y: 48, w: 184, h: 64 },
    testFile && { id: 'tests', label: testFile.path.split('/').pop(), sub: testFile.path, role: 'Verification', kind: 'store', layer: 'Tests', x: 492, y: 188, w: 184, h: 64 },
  ].filter(Boolean);

  const nodes = (flowCandidates.length >= 2 ? flowCandidates : (dirs.length ? dirs : rootFiles).slice(0, 5).map((entry, idx) => ({
    id: `node_${idx}`,
    label: entry.name,
    sub: entry.path,
    role: entry.type === 'dir' ? 'Directory' : 'Root File',
    kind: ['route', 'module', 'compiler', 'store'][idx % 4],
    layer: entry.type === 'dir' ? 'Core' : 'Config',
    x: idx === 0 ? 36 : idx < 3 ? 256 : 492,
    y: idx === 0 ? 120 : idx % 2 === 1 ? 48 : 188,
    w: 168,
    h: 64,
  }))).map((n) => ({
    ...n,
    protocol: 'GitHub Tree',
    latency: '—',
    rps: n.role,
    status: 'Indexed',
    path: n.sub,
    deps: [meta.default_branch || 'main'],
    snippet: `// ${n.sub}`,
    summary: describeFileRole(n.sub),
    inbound: n.id === 'entry' ? [] : ['Entrypoint'],
    outbound: n.id === 'entry' ? ['Routing / API', 'Core Module'] : [],
  }));

  const edges = [];
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  if (byId.entry && byId.routing) edges.push({ from: 'entry', to: 'routing', dashed: false, label: 'dispatch' });
  if (byId.entry && byId.core) edges.push({ from: 'entry', to: 'core', dashed: false, label: 'invoke' });
  if (byId.routing && byId.core) edges.push({ from: 'routing', to: 'core', dashed: true, label: 'call' });
  if (byId.core && byId.config) edges.push({ from: 'core', to: 'config', dashed: true, label: 'config' });
  if (byId.core && byId.tests) edges.push({ from: 'core', to: 'tests', dashed: true, label: 'verify' });
  if (!edges.length && nodes.length > 1) {
    nodes.slice(1).forEach((n) => edges.push({ from: nodes[0].id, to: n.id, dashed: true, label: 'flow' }));
  }

  const declaredDeps = pkgJson
    ? Object.entries({ ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) }).map(([name, ver]) => ({
        name,
        version: String(ver),
        category: pkgJson.devDependencies?.[name] ? 'Build' : 'Core',
        usage: 'package.json',
        share: 'Declared',
        license: meta.license?.spdx_id || '—',
      }))
    : [];

  const readmeLines = (readmeText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 24 && !l.startsWith('#') && !l.startsWith('![') && !l.startsWith('<'))
    .slice(0, 3);

  const hasTests =
    (pkgJson?.scripts?.test && !pkgJson.scripts.test.includes('no test specified')) ||
    effectiveTree.some((f) => /test|pytest|pyproject\.toml/i.test(f.path || f.name || ''));

  /** @type {Record<string, { lang: string, highlightLines: number[], original: string[], modified: string[] | null }>} */
  const emptyFiles = {};

  return {
    id: meta.full_name || repoName,
    url: meta.html_url || `https://github.com/${repoName}`,
    branch: meta.default_branch || 'main',
    visibility: meta.visibility || 'public',
    commitSha: meta.default_branch || 'HEAD',
    supported: Boolean(hasTests),
    supportNote: hasTests
      ? `${langEntries[0]?.name || 'Repo'} + tests detected`
      : 'No root test script detected (preview supported)',
    overview: {
      description: meta.description || 'No repository description provided on GitHub.',
      problemSolved: readmeLines[0] || `Open-source repository hosted at github.com/${repoName}.`,
      readmeSummary: readmeLines.join(' ') || meta.description || 'Explore files and open issues below.',
      features: (meta.topics && meta.topics.length ? meta.topics.slice(0, 3) : langEntries.slice(0, 3).map((l) => l.name)),
      installCmd: pkgJson ? 'npm install && npm test' : 'git clone ' + (meta.html_url || `https://github.com/${repoName}`),
      stars: meta.stargazers_count || 0,
      forks: meta.forks_count || 0,
      contributors: meta.subscribers_count || meta.watchers_count || 0,
      license: meta.license?.spdx_id || 'Unspecified',
      activity: meta.pushed_at ? `Last push ${new Date(meta.pushed_at).toLocaleDateString()}` : 'Active',
      pushedAt: meta.pushed_at,
      topics: meta.topics || [],
    },
    issuesMeta: {
      total: meta.open_issues_count ?? cleanIssues.length,
      goodFirst: cleanIssues.filter((i) => i.category === 'good_first_issue').length,
      helpWanted: cleanIssues.filter((i) => i.category === 'help_wanted').length,
      bugs: cleanIssues.filter((i) => i.category === 'bug').length,
      features: cleanIssues.filter((i) => i.category === 'feature').length,
      bounties: cleanIssues.filter((i) => i.category === 'bounty').length,
    },
    issues: cleanIssues,
    files: emptyFiles,
    rawTree: Array.isArray(contentsRaw) ? contentsRaw : [],
    architecture: {
      runtimeLabel: langEntries[0]?.name || 'Multi-lang',
      locLabel: `${allBlobs.length || nodes.length} files indexed`,
      totalLatency: `${folderBreakdown.length} folders`,
      packagesCount: `${declaredDeps.length || langEntries.length} Tracked`,
      mermaid: '',
      workflow: ['01 Entrypoint', '02 Routing / API', '03 Core Logic', '04 Config & Tests'],
      directories: (dirs.length ? dirs : rootFiles).slice(0, 4).map((d) => ({
        path: `${d.path}${d.type === 'dir' ? '/' : ''}`,
        role: describeFolderRole(d.path),
      })),
      folderBreakdown,
      layers: ['All', ...new Set(nodes.map((n) => n.layer))],
      nodes,
      edges,
      dataflow: [
        { step: '01', title: 'Entrypoint', nodeId: nodes[0]?.id || '', metric: entryFile?.path?.split('/').pop() || 'Root', detail: entryFile ? describeFileRole(entryFile.path) : `Loaded ${meta.full_name} on ${meta.default_branch}.` },
        { step: '02', title: 'Routing / Dispatch', nodeId: nodes[1]?.id || nodes[0]?.id || '', metric: routeFile?.path?.split('/').pop() || 'Routes', detail: routeFile ? describeFileRole(routeFile.path) : 'Handles request/component routing.' },
        { step: '03', title: 'Core Modules', nodeId: nodes[2]?.id || nodes[0]?.id || '', metric: `${folderBreakdown.length} dirs`, detail: coreFile ? describeFileRole(coreFile.path) : 'Primary business logic and shared modules.' },
        { step: '04', title: 'Manifests & Config', nodeId: nodes[3]?.id || nodes[0]?.id || '', metric: `${declaredDeps.length} deps`, detail: configFile ? describeFileRole(configFile.path) : 'Build scripts, environment, and dependency definitions.' },
        { step: '05', title: 'Test Verification', nodeId: nodes[4]?.id || nodes[0]?.id || '', metric: hasTests ? 'Detected' : 'Optional', detail: testFile ? describeFileRole(testFile.path) : 'Automated unit/integration tests.' },
      ],
    },
    techStack: {
      languages: langEntries,
      backendStack: /** @type {string[]} */ ([]),
      categories: [
        { group: 'Primary', items: langEntries.slice(0, 2).map((l) => l.name) },
        { group: 'Packages', items: declaredDeps.slice(0, 2).map((d) => d.name).length ? declaredDeps.slice(0, 2).map((d) => d.name) : ['Root manifests'] },
      ],
      runtimes: langEntries.slice(0, 4).map((l) => ({
        name: l.name,
        role: 'Language',
        metric: `${l.pct}%`,
      })),
      workflowPaths: (dirs.length ? dirs : rootFiles).slice(0, 3).map((d) => ({
        label: d.type === 'dir' ? 'Module' : 'File',
        path: d.path,
      })),
      stackCategories: ['All', 'Core', 'Build'],
      packages: declaredDeps.slice(0, 12),
      details: /** @type {Record<string, string>} */ (
        Object.fromEntries(langEntries.map((l) => [l.name, `${l.name} makes up ${l.pct}% of this repository (${l.files}).`]))
      ),
    },
  };
}

export function getFallbackBundle(repoName) {
  const lower = (repoName || '').toLowerCase();
  if (DEMO_REPOS[lower]) return DEMO_REPOS[lower];
  const base = DEMO_REPOS['vercel/next.js'];
  return {
    ...base,
    id: repoName || base.id,
    url: repoName ? `https://github.com/${repoName}` : base.url,
    overview: {
      ...base.overview,
      description: `Previewing ${repoName || base.id} with offline/sample workspace telemetry because live GitHub data could not be reached right now.`,
    },
  };
}

