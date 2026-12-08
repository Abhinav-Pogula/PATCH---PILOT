import { useEffect, useState } from 'react';
import { loadDirectoryOrFile } from '../api.js';
import ArchMeshSvg from '../components/ArchMeshSvg.jsx';
import { pageHref } from '../navigation.js';

export default function ArchitecturePage({ repo, bundle }) {
  const arch = bundle.architecture;
  const stack = bundle.techStack;
  const folders = arch?.folderBreakdown || [];

  const [activeLayer, setActiveLayer] = useState('All');
  const [selectedNodeId, setSelectedNodeId] = useState(arch?.nodes?.[0]?.id || '');
  const [activeCategory, setActiveCategory] = useState('All');

  // Folder-by-folder & file-by-file breakdown state
  const [folderQuery, setFolderQuery] = useState('');
  const [selectedFolderPath, setSelectedFolderPath] = useState(folders[0]?.path || '(root)');
  const [showAllFolders, setShowAllFolders] = useState(false);

  // Inline file source preview state
  const [previewPath, setPreviewPath] = useState('');
  const [previewState, setPreviewState] = useState({ key: '', text: '', error: '' });
  const previewLoading = Boolean(previewPath) && previewState.key !== `${repo}:${previewPath}`;

  useEffect(() => {
    if (!previewPath) return undefined;
    let active = true;
    const key = `${repo}:${previewPath}`;
    loadDirectoryOrFile(repo, previewPath, bundle)
      .then((res) => {
        if (!active) return;
        setPreviewState({
          key,
          text: res.kind === 'file' ? res.text : '// Directory selected',
          error: '',
        });
      })
      .catch((err) => {
        if (!active) return;
        setPreviewState({ key, text: '', error: err.message });
      });
    return () => {
      active = false;
    };
  }, [repo, previewPath, bundle]);

  const selectedNode = arch?.nodes?.find((n) => n.id === selectedNodeId) || arch?.nodes?.[0];
  const filteredPackages =
    activeCategory === 'All'
      ? stack.packages || []
      : (stack.packages || []).filter((p) => p.category === activeCategory);

  const q = folderQuery.trim().toLowerCase();
  const visibleFolders = q
    ? folders.filter(
        (f) =>
          f.path.toLowerCase().includes(q) ||
          f.role.toLowerCase().includes(q) ||
          f.files.some((file) => file.name.toLowerCase().includes(q) || file.role.toLowerCase().includes(q)),
      )
    : folders;

  const activeFolder =
    visibleFolders.find((f) => f.path === selectedFolderPath) || visibleFolders[0] || folders[0] || null;
  const totalExplainedFiles = folders.reduce((sum, f) => sum + (f.files?.length || 0), 0);

  return (
    <main className="flex-1 px-md lg:px-lg py-md max-w-[1440px] w-full mx-auto flex flex-col gap-lg">
      {/* Top System Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-md items-stretch">
        <div className="pp-bento-card rounded-2xl border p-lg flex flex-col justify-between gap-sm">
          <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase tracking-wider">
            Flow Components
          </span>
          <div className="flex items-baseline justify-between gap-sm">
            <span className="font-display text-2xl text-dark-on-surface tabular-nums">
              {arch?.nodes?.length || 0} Nodes
            </span>
            <span className="font-mono text-mono-xs text-dark-primary">{arch?.edges?.length || 0} links</span>
          </div>
        </div>

        <div className="pp-bento-card rounded-2xl border p-lg flex flex-col justify-between gap-sm">
          <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase tracking-wider">
            Folders &amp; Files
          </span>
          <div className="flex items-baseline justify-between gap-sm">
            <span className="font-display text-2xl text-dark-on-surface tabular-nums">
              {folders.length} Folders
            </span>
            <span className="font-mono text-mono-xs text-sky-400 tabular-nums">{totalExplainedFiles} files</span>
          </div>
        </div>

        <div className="pp-bento-card rounded-2xl border p-lg flex flex-col justify-between gap-sm">
          <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase tracking-wider">
            Primary Runtime
          </span>
          <div className="flex items-baseline justify-between gap-sm">
            <span className="font-display text-2xl text-dark-on-surface truncate">
              {arch?.runtimeLabel || stack.languages?.[0]?.name || 'Multi'}
            </span>
            <span className="font-mono text-mono-xs text-dark-primary shrink-0">{bundle.branch}</span>
          </div>
        </div>

        <div className="pp-bento-card rounded-2xl border p-lg flex flex-col justify-between gap-sm">
          <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase tracking-wider">
            Support Check
          </span>
          <div className="flex items-baseline justify-between gap-sm">
            <span className="font-display text-2xl text-dark-on-surface">
              {bundle.supported ? 'Supported' : 'Preview'}
            </span>
            <span className="font-mono text-mono-xs text-dark-primary truncate">{arch?.packagesCount}</span>
          </div>
        </div>
      </section>

      {/* Section 01: Complete Architecture Flow & Interactive Service Mesh */}
      <section id="section-topology" className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-stretch">
        <article className="pp-bento-card lg:col-span-8 rounded-2xl border p-xl flex flex-col justify-between gap-lg">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <div>
              <span className="font-mono text-mono-xs text-dark-primary uppercase tracking-wider">
                01 / System Flow
              </span>
              <h2 className="font-display text-2xl text-dark-on-surface mt-xs font-medium">
                End-to-End Architecture &amp; <em className="italic text-dark-primary font-normal">Module Graph</em>
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-xs" role="tablist" aria-label="Architecture Layer Filter">
              {(arch?.layers || ['All']).map((layer) => (
                <button
                  key={layer}
                  type="button"
                  onClick={() => setActiveLayer(layer)}
                  className={`px-sm py-xs rounded-full font-mono text-mono-xs border transition-colors ${
                    activeLayer === layer
                      ? 'bg-dark-primary/15 border-dark-primary text-dark-primary'
                      : 'bg-white/[0.04] border-white/[0.08] text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {layer}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-dark-surface/60 p-md overflow-hidden">
            <ArchMeshSvg
              architecture={arch}
              selectedNodeId={selectedNode?.id}
              onSelectNode={(id) => {
                setSelectedNodeId(id);
                const node = arch?.nodes?.find((n) => n.id === id);
                if (node?.path) setPreviewPath(node.path);
              }}
              activeLayer={activeLayer}
              viewBox="0 0 720 320"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-sm pt-xs border-t border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-md font-mono text-mono-xs text-dark-on-surface-variant">
              <span className="inline-flex items-center gap-xs">
                <span className="w-2 h-2 rounded-full bg-dark-primary" /> Selected / Active Module
              </span>
              <span className="inline-flex items-center gap-xs">Dashed Connector = Async / Reference Flow</span>
            </div>
            <span className="font-mono text-mono-xs text-dark-on-surface-variant">
              Click any node to inspect its role &amp; source file
            </span>
          </div>
        </article>

        {/* Selected Node Inspector */}
        <aside className="pp-bento-card lg:col-span-4 rounded-2xl border p-xl flex flex-col justify-between gap-lg">
          {selectedNode ? (
            <div className="flex flex-col gap-md">
              <div className="flex items-start justify-between gap-sm">
                <div>
                  <span className="font-mono text-mono-xs text-dark-primary uppercase tracking-wider">
                    {selectedNode.layer} Layer
                  </span>
                  <h3 className="font-display text-2xl text-dark-on-surface mt-xs">{selectedNode.label}</h3>
                </div>
                <span className="px-sm py-0.5 rounded-full bg-dark-primary/15 text-dark-primary font-mono text-mono-xs">
                  {selectedNode.status}
                </span>
              </div>

              <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                {selectedNode.summary}
              </p>

              <div className="grid grid-cols-2 gap-sm">
                <div className="p-sm rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <span className="font-mono text-mono-xs text-dark-on-surface-variant block">Protocol</span>
                  <span className="font-mono text-mono-xs text-dark-on-surface mt-xs block">
                    {selectedNode.protocol}
                  </span>
                </div>
                <div className="p-sm rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <span className="font-mono text-mono-xs text-dark-on-surface-variant block">Role</span>
                  <span className="font-mono text-mono-xs text-dark-primary mt-xs block tabular-nums">
                    {selectedNode.role}
                  </span>
                </div>
              </div>

              <div className="p-sm rounded-lg bg-dark-surface/60 border border-white/[0.07]">
                <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase block">Entry File</span>
                <code className="font-mono text-mono-xs text-dark-on-surface break-all mt-xs block">
                  {selectedNode.path}
                </code>
              </div>

              <div className="flex flex-col gap-xs">
                <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase">Connections</span>
                <div className="flex flex-wrap gap-xs">
                  {(selectedNode.inbound || []).map((i) => (
                    <span
                      key={i}
                      className="px-sm py-0.5 rounded-sm bg-white/[0.04] border border-white/[0.07] font-mono text-mono-xs text-dark-on-surface-variant"
                    >
                      ← {i}
                    </span>
                  ))}
                  {(selectedNode.outbound || []).map((o) => (
                    <span
                      key={o}
                      className="px-sm py-0.5 rounded-sm bg-dark-primary/10 border border-dark-primary/25 font-mono text-mono-xs text-dark-primary"
                    >
                      → {o}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="font-body text-body-md text-dark-on-surface-variant">Select a node to inspect.</p>
          )}

          <div className="pt-md border-t border-white/[0.06] flex items-center justify-between gap-sm">
            <span className="font-mono text-mono-xs text-dark-on-surface-variant">Revision: {bundle.commitSha}</span>
            <a href={pageHref('workspace', repo)} className="font-mono text-mono-xs text-dark-primary hover:underline">
              Open Workspace →
            </a>
          </div>
        </aside>
      </section>

      {/* Section 02: End-to-End Request & Execution Flow Pipeline */}
      <section id="section-dataflow" className="pp-bento-card rounded-2xl border p-xl flex flex-col gap-lg">
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <div>
            <span className="font-mono text-mono-xs text-dark-primary uppercase tracking-wider">
              02 / Execution Pipeline
            </span>
            <h2 className="font-display text-2xl text-dark-on-surface mt-xs font-medium">
              End-to-End Repository <em className="italic text-dark-primary font-normal">Flow</em>
            </h2>
          </div>
          <span className="px-sm py-xs rounded-full bg-white/[0.05] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface tabular-nums">
            {arch?.dataflow?.length || 0} Stages · {arch?.totalLatency || 'Indexed'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-md items-stretch">
          {(arch?.dataflow || []).map((st) => {
            const isSel = st.nodeId === selectedNode?.id;
            return (
              <button
                key={st.step}
                type="button"
                onClick={() => setSelectedNodeId(st.nodeId)}
                className={`text-left p-md rounded-xl border transition-colors flex flex-col justify-between gap-sm ${
                  isSel
                    ? 'bg-dark-primary/10 border-dark-primary/50'
                    : 'bg-white/[0.025] border-white/[0.06] hover:border-white/[0.16]'
                }`}
              >
                <div className="flex items-center justify-between gap-xs">
                  <span className={`font-mono text-mono-xs ${isSel ? 'text-dark-primary' : 'text-dark-on-surface-variant'}`}>
                    {st.step}
                  </span>
                  <span className="font-mono text-mono-xs text-dark-on-surface truncate max-w-[110px]">
                    {st.metric}
                  </span>
                </div>
                <div>
                  <p className="font-display text-lg text-dark-on-surface">{st.title}</p>
                  <p className="font-body text-body-md text-dark-on-surface-variant mt-xs leading-relaxed">
                    {st.detail}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 03: Complete Folder-by-Folder & File-by-File Architecture Breakdown */}
      <section id="section-folders" className="pp-bento-card rounded-2xl border p-xl flex flex-col gap-lg">
        <div className="flex flex-wrap items-center justify-between gap-md">
          <div>
            <span className="font-mono text-mono-xs text-dark-primary uppercase tracking-wider">
              03 / Repository Structure Explained
            </span>
            <h2 className="font-display text-2xl text-dark-on-surface mt-xs font-medium">
              Every Folder &amp; <em className="italic text-dark-primary font-normal">File Explained</em>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-sm">
            <input
              type="search"
              value={folderQuery}
              onChange={(e) => setFolderQuery(e.target.value)}
              placeholder="Filter folders or files..."
              className="h-9 px-md rounded-xl bg-white/[0.04] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface placeholder:text-dark-on-surface-variant focus:outline-none focus:border-dark-primary/60"
            />
            <button
              type="button"
              onClick={() => setShowAllFolders((v) => !v)}
              className={`h-9 px-md rounded-xl border font-mono text-mono-xs transition-colors ${
                showAllFolders
                  ? 'bg-dark-primary/15 border-dark-primary text-dark-primary'
                  : 'bg-white/[0.04] border-white/[0.08] text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              {showAllFolders ? 'Focused Folder View' : 'Show All Folders & Files'}
            </button>
          </div>
        </div>

        {showAllFolders ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-lg">
            {visibleFolders.map((folder) => (
              <div
                key={folder.path}
                className="p-lg rounded-xl bg-white/[0.025] border border-white/[0.07] flex flex-col gap-md"
              >
                <div className="flex items-start justify-between gap-sm pb-sm border-b border-white/[0.06]">
                  <div className="min-w-0">
                    <h3 className="font-mono text-label-lg text-dark-primary truncate">{folder.path}</h3>
                    <p className="font-body text-body-md text-dark-on-surface-variant mt-xs leading-relaxed">
                      {folder.role}
                    </p>
                  </div>
                  <span className="font-mono text-mono-xs text-dark-on-surface-variant shrink-0">
                    {folder.files.length} files
                  </span>
                </div>

                <div className="flex flex-col gap-xs max-h-64 overflow-y-auto pp-scrollbar">
                  {folder.files.map((file) => (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => {
                        setSelectedFolderPath(folder.path);
                        setShowAllFolders(false);
                        setPreviewPath(file.path);
                      }}
                      className="p-sm rounded-lg bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.05] text-left transition-colors flex flex-col gap-0.5"
                    >
                      <span className="font-mono text-mono-xs text-dark-on-surface">{file.name}</span>
                      <span className="font-body text-body-md text-dark-on-surface-variant">{file.role}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-start">
            {/* Folder Selector List */}
            <div className="lg:col-span-5 flex flex-col gap-xs max-h-[540px] overflow-y-auto pp-scrollbar pr-xs">
              {visibleFolders.length ? (
                visibleFolders.map((folder) => {
                  const active = activeFolder?.path === folder.path;
                  return (
                    <button
                      key={folder.path}
                      type="button"
                      onClick={() => {
                        setSelectedFolderPath(folder.path);
                        setPreviewPath('');
                      }}
                      className={`p-md rounded-xl border text-left transition-colors flex flex-col gap-xs ${
                        active
                          ? 'bg-dark-primary/10 border-dark-primary/45'
                          : 'bg-white/[0.025] border-white/[0.06] hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-sm">
                        <span className={`font-mono text-label-md truncate ${active ? 'text-dark-primary' : 'text-dark-on-surface'}`}>
                          {folder.path}
                        </span>
                        <span className="font-mono text-mono-xs text-dark-on-surface-variant shrink-0">
                          {folder.files.length} files
                        </span>
                      </div>
                      <p className="font-body text-body-md text-dark-on-surface-variant leading-snug">
                        {folder.role}
                      </p>
                    </button>
                  );
                })
              ) : (
                <p className="font-body text-body-md text-dark-on-surface-variant">
                  No folders matched &ldquo;{folderQuery}&rdquo;.
                </p>
              )}
            </div>

            {/* Selected Folder Files & Inline Source Viewer */}
            <div className="lg:col-span-7 flex flex-col gap-md">
              {activeFolder ? (
                <>
                  <div className="p-lg rounded-xl bg-white/[0.03] border border-white/[0.07] flex flex-col gap-xs">
                    <span className="font-mono text-mono-xs text-sky-400 uppercase">Selected Directory</span>
                    <h3 className="font-display text-2xl text-dark-on-surface">{activeFolder.path}</h3>
                    <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                      {activeFolder.role}
                    </p>
                  </div>

                  <div className="flex flex-col gap-xs max-h-[340px] overflow-y-auto pp-scrollbar">
                    {activeFolder.files.length ? (
                      activeFolder.files.map((file) => {
                        const isPreviewing = previewPath === file.path;
                        return (
                          <button
                            key={file.path}
                            type="button"
                            onClick={() => setPreviewPath(isPreviewing ? '' : file.path)}
                            className={`p-md rounded-xl border text-left transition-colors flex flex-col gap-1 ${
                              isPreviewing
                                ? 'bg-white/[0.08] border-sky-400/50'
                                : 'bg-white/[0.025] border-white/[0.06] hover:bg-white/[0.05]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-sm">
                              <span className="font-mono text-label-md text-dark-on-surface">{file.name}</span>
                              <span className="font-mono text-mono-xs text-sky-400 shrink-0">
                                {isPreviewing ? 'Hide Source' : 'Inspect File →'}
                              </span>
                            </div>
                            <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                              {file.role}
                            </p>
                          </button>
                        );
                      })
                    ) : (
                      <p className="font-body text-body-md text-dark-on-surface-variant">
                        This directory contains nested subdirectories listed in the folder panel.
                      </p>
                    )}
                  </div>

                  {previewPath && (
                    <div className="rounded-xl border border-white/[0.1] bg-black/55 p-md flex flex-col gap-sm">
                      <div className="flex items-center justify-between gap-sm">
                        <span className="font-mono text-mono-xs text-dark-primary truncate">{previewPath}</span>
                        <button
                          type="button"
                          onClick={() => setPreviewPath('')}
                          className="font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface"
                        >
                          Close
                        </button>
                      </div>
                      {previewLoading ? (
                        <p className="font-mono text-mono-xs text-dark-on-surface-variant">Loading file contents…</p>
                      ) : previewState.error ? (
                        <p className="font-mono text-mono-xs text-amber-300">{previewState.error}</p>
                      ) : (
                        <pre className="font-mono text-mono-xs text-dark-on-surface-variant overflow-auto max-h-72 pp-scrollbar">
                          {previewState.text.slice(0, 14000)}
                        </pre>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="font-body text-body-md text-dark-on-surface-variant">
                  Select a folder on the left to inspect every file inside it.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section 04: Technology Stack Breakdown */}
      <section id="section-stack" className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-stretch">
        <article className="pp-bento-card lg:col-span-5 rounded-2xl border p-xl flex flex-col justify-between gap-lg">
          <div className="flex flex-col gap-md">
            <div className="flex items-center justify-between gap-sm">
              <div>
                <span className="font-mono text-mono-xs text-dark-primary uppercase tracking-wider">
                  04 / Codebase Composition
                </span>
                <h2 className="font-display text-2xl text-dark-on-surface mt-xs">Languages &amp; Runtimes</h2>
              </div>
              <span className="px-sm py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface tabular-nums">
                {arch?.locLabel || '—'}
              </span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-white/[0.06] overflow-hidden flex gap-0.5">
              {(stack.languages || []).map((l) => (
                <div key={l.name} style={{ width: `${l.pct}%`, background: l.color }} className="h-full" />
              ))}
            </div>

            <div className="flex flex-col gap-xs">
              {(stack.languages || []).map((l) => (
                <div
                  key={l.name}
                  className="flex items-center justify-between gap-sm px-sm py-xs rounded-lg bg-white/[0.025] border border-white/[0.05]"
                >
                  <div className="flex items-center gap-sm">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: l.color }} />
                    <span className="font-label text-label-md text-dark-on-surface">{l.name}</span>
                  </div>
                  <div className="flex items-center gap-md font-mono text-mono-xs">
                    <span className="text-dark-on-surface-variant">{l.files}</span>
                    <span className="text-dark-on-surface tabular-nums">{l.pct}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-sm pt-md border-t border-white/[0.06]">
            <span className="font-mono text-mono-xs text-dark-on-surface-variant uppercase tracking-wider">
              Execution &amp; Build Targets
            </span>
            <div className="grid grid-cols-2 gap-sm">
              {(stack.runtimes || []).map((rt) => (
                <div key={rt.name} className="p-sm rounded-lg bg-white/[0.025] border border-white/[0.06] flex flex-col gap-xs">
                  <span className="font-label text-label-md text-dark-on-surface">{rt.name}</span>
                  <div className="flex items-center justify-between gap-xs font-mono text-mono-xs">
                    <span className="text-dark-on-surface-variant">{rt.role}</span>
                    <span className="text-dark-primary tabular-nums">{rt.metric}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </article>

        <article className="pp-bento-card lg:col-span-7 rounded-2xl border p-xl flex flex-col justify-between gap-md">
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <div>
              <span className="font-mono text-mono-xs text-dark-primary uppercase tracking-wider">
                Dependency Matrix
              </span>
              <h2 className="font-display text-2xl text-dark-on-surface mt-xs">
                Packages &amp; Tooling
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-xs">
              {(stack.stackCategories || ['All']).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-sm py-xs rounded-full font-mono text-mono-xs border transition-colors ${
                    activeCategory === cat
                      ? 'bg-dark-primary/15 border-dark-primary text-dark-primary'
                      : 'bg-white/[0.04] border-white/[0.08] text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredPackages.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-sm">
              {filteredPackages.map((pkg) => (
                <div
                  key={pkg.name}
                  className="p-md rounded-xl bg-white/[0.025] border border-white/[0.06] flex flex-col justify-between gap-sm"
                >
                  <div className="flex items-start justify-between gap-sm">
                    <div className="min-w-0">
                      <p className="font-mono text-label-md text-dark-on-surface truncate">{pkg.name}</p>
                      <span className="font-mono text-mono-xs text-dark-on-surface-variant">
                        {pkg.category} · {pkg.license}
                      </span>
                    </div>
                    <span className="px-sm py-0.5 rounded-sm bg-white/[0.06] border border-white/[0.12] text-dark-on-surface font-mono text-mono-xs shrink-0">
                      {pkg.version}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-sm pt-xs border-t border-white/[0.05] font-mono text-mono-xs">
                    <span className="text-dark-on-surface tabular-nums">{pkg.usage}</span>
                    <span className="text-dark-on-surface-variant tabular-nums">{pkg.share}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="font-body text-body-md text-dark-on-surface-variant">
              No root manifest dependencies detected for this filter.
            </p>
          )}
        </article>
      </section>
    </main>
  );
}
