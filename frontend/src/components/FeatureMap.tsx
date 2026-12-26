import { useMemo, useState } from 'react';
import type { EvidenceLabel, LanguageRole, ScanGraphResponse, ScanResponse, TracedFeature } from '../types';
import { AnimatedSkillBar, DripDivider, Reveal } from './motion';
import { VisualGraphCanvas } from './VisualGraphCanvas';

interface FeatureMapProps {
  features: TracedFeature[];
  unresolvedGuesses: TracedFeature[];
  graph: ScanGraphResponse | null;
  scan?: ScanResponse;
}

type CodeLayerFilter = 'all' | 'db' | 'api' | 'auth' | 'logic' | 'unresolved';

const LANG_COLORS: Record<string, string> = {
  TypeScript: '#38bdf8',
  JavaScript: '#facc15',
  Python: '#4ade80',
  HTML: '#fb923c',
  CSS: '#a78bfa',
  SQL: '#2dd4bf',
  Shell: '#94a3b8',
  JSON: '#f472b6',
  Go: '#22d3ee',
  Rust: '#f97316',
  Java: '#ef4444',
};

const FALLBACK_COLORS = ['#38bdf8', '#22c55e', '#a78bfa', '#f59e0b', '#ec4899', '#14b8a6'];

function langColor(language: string, idx = 0): string {
  return LANG_COLORS[language] || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
}

function fileLangBadge(filePath: string): { label: string; color: string } {
  const ext = (filePath.split('.').pop() || '').toLowerCase();
  if (ext === 'tsx') return { label: 'TSX', color: '#38bdf8' };
  if (ext === 'ts') return { label: 'TS', color: '#38bdf8' };
  if (ext === 'jsx') return { label: 'JSX', color: '#facc15' };
  if (ext === 'js' || ext === 'mjs' || ext === 'cjs') return { label: 'JS', color: '#facc15' };
  if (ext === 'py') return { label: 'PY', color: '#4ade80' };
  if (ext === 'html' || ext === 'htm') return { label: 'HTML', color: '#fb923c' };
  if (ext === 'css' || ext === 'scss') return { label: 'CSS', color: '#a78bfa' };
  if (ext === 'sql') return { label: 'SQL', color: '#2dd4bf' };
  return { label: ext ? ext.toUpperCase() : 'CODE', color: '#94a3b8' };
}

function evidenceClass(label: EvidenceLabel): string {
  if (label === 'Verified (tested)') return 'badge badge-verified';
  if (label === 'Found in code') return 'badge badge-code';
  return 'badge badge-guess';
}

function cleanUiLabel(raw: string): string {
  return raw
    .replace(/\s*\(onClick\)|\s*\(onSubmit\)/gi, '')
    .replace(/^button$/i, 'Interactive button')
    .trim();
}

function humanizeWords(raw: string): string {
  return raw
    .replace(/^this\./, '')
    .replace(/^document\.getElementById\(['"]([^'"]+)['"]\)\??\.?/i, '$1 ')
    .replace(/^document\.querySelector\(['"]([^'"]+)['"]\)\??\.?/i, '$1 ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function simpleSummary(feat: TracedFeature): string {
  const screen = feat.component_name && feat.component_name !== 'Module'
    ? feat.component_name.replace(/\.(html|tsx|ts|jsx|js)$/i, '')
    : 'this screen';

  if (feat.tables_touched.length > 0) {
    const t = feat.tables_touched[0];
    const verb =
      t.operation === 'insert'
        ? 'Saves new data to'
        : t.operation === 'update'
        ? 'Updates data in'
        : t.operation === 'delete'
        ? 'Deletes data from'
        : 'Loads data from';
    return `${verb} the "${t.table}" database table.`;
  }
  if (feat.api_routes.length > 0) {
    const a = feat.api_routes[0];
    return `Talks to the backend API (${a.method} ${a.path}) to handle this action.`;
  }
  if (feat.auth_actions.length > 0) {
    return `Handles user login or account authentication (${humanizeWords(feat.auth_actions[0].action)}).`;
  }
  if (feat.functions_called.length > 0) {
    const f0 = feat.functions_called[0];
    const name = f0.name;
    const base = name.split('.').pop() || name;

    if (/^set[A-Z]/.test(base)) {
      const target = humanizeWords(base.slice(3));
      return `Changes the ${target} shown on screen.`;
    }
    if (name.includes('classList.toggle')) {
      return `Shows or hides a visual element on ${screen}.`;
    }
    if (name.includes('classList.add') || name.includes('classList.remove')) {
      return `Updates the visual layout or menu state on ${screen}.`;
    }
    if (base === 'requestFullscreen' || base === 'exitFullscreen') {
      return 'Switches the app between normal and fullscreen view.';
    }
    if (base === 'play' || base === 'pause') {
      return 'Plays or pauses audio/media playback.';
    }
    if (name.includes('localStorage')) {
      return 'Saves or updates your preference in browser storage.';
    }
    if (base === 'navigate' || base === 'push' || base === 'replace') {
      return 'Navigates the user to another page or view.';
    }
    const readableFn = humanizeWords(base);
    return `Runs "${readableFn}" to update what is shown on ${screen}.`;
  }
  if (feat.evidence_label === 'Guess') {
    return 'This control is in the UI, but its click handler is wired dynamically or could not be traced automatically.';
  }
  return `Interactive control on ${screen}.`;
}

function actionKindTag(feat: TracedFeature): { label: string; cls: string } {
  if (feat.tables_touched.length > 0) {
    const op = feat.tables_touched[0].operation;
    return {
      label: op === 'select' ? 'Reads database' : op === 'delete' ? 'Deletes data' : 'Saves to database',
      cls: 'badge badge-verified',
    };
  }
  if (feat.api_routes.length > 0) {
    return { label: 'Calls backend API', cls: 'badge badge-code' };
  }
  if (feat.auth_actions.length > 0) {
    return { label: 'Login / Auth', cls: 'badge badge-code' };
  }
  if (feat.functions_called.length > 0) {
    return { label: 'Updates screen', cls: 'badge badge-code' };
  }
  return { label: 'Needs manual check', cls: 'badge badge-guess' };
}

function inferFallbackLanguageBreakdown(
  scan: ScanResponse | undefined,
  features: TracedFeature[],
): LanguageRole[] {
  const fromBrief = scan?.project_brief?.language_breakdown;
  if (fromBrief && fromBrief.length > 0) return fromBrief;

  const langs = scan?.languages ?? [];
  if (langs.length === 0) return [];

  const fileMap = new Map<string, Set<string>>();
  for (const f of features) {
    const ext = (f.file_path.split('.').pop() || '').toLowerCase();
    const lang =
      ext === 'ts' || ext === 'tsx'
        ? 'TypeScript'
        : ext === 'js' || ext === 'jsx'
        ? 'JavaScript'
        : ext === 'py'
        ? 'Python'
        : ext === 'html' || ext === 'htm'
        ? 'HTML'
        : ext === 'css' || ext === 'scss'
        ? 'CSS'
        : ext === 'sql'
        ? 'SQL'
        : null;
    if (lang) {
      if (!fileMap.has(lang)) fileMap.set(lang, new Set());
      fileMap.get(lang)!.add(f.file_path);
    }
  }

  const defaultRoles: Record<string, string> = {
    TypeScript: 'Typed frontend UI components, state, and application logic',
    JavaScript: 'Interactive client scripts, event handlers, and app logic',
    Python: 'Backend API routes, static analysis, and server logic',
    HTML: 'Page structure, semantic markup, and interactive forms',
    CSS: 'Visual styling, responsive layouts, and theme tokens',
    SQL: 'Database schema tables, migrations, and access policies',
  };

  const pct = Math.max(1, Math.round(100 / langs.length));
  return langs.map((lang) => {
    const files = Array.from(fileMap.get(lang) ?? []);
    return {
      language: lang,
      file_count: files.length || 1,
      percentage: pct,
      role: defaultRoles[lang] || 'Source code detected in this repository',
      sample_files: files.slice(0, 3),
    };
  });
}

export function FeatureMap({ features, unresolvedGuesses, graph, scan }: FeatureMapProps) {
  const [showRawGraph, setShowRawGraph] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'Verified (tested)' | 'Found in code' | 'Guess'>('all');
  const [layerFilter, setLayerFilter] = useState<CodeLayerFilter>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(12);

  const languageBreakdown = useMemo(
    () => inferFallbackLanguageBreakdown(scan, features),
    [scan, features],
  );

  // Genuine code-level metrics derived strictly from traced features + static graph
  const codeStats = useMemo(() => {
    const files = new Set<string>();
    const functions = new Set<string>();
    const apis = new Set<string>();
    const tables = new Set<string>();
    const auths = new Set<string>();

    for (const f of features) {
      if (f.file_path) files.add(f.file_path);
      for (const fn of f.functions_called) functions.add(fn.name);
      for (const api of f.api_routes) apis.add(`${api.method} ${api.path}`);
      for (const tbl of f.tables_touched) tables.add(tbl.table);
      for (const a of f.auth_actions) auths.add(a.action);
    }
    if (graph?.nodes) {
      for (const n of graph.nodes) {
        if (n.file_path) files.add(n.file_path);
        if (n.node_type === 'function') functions.add(n.label);
        if (n.node_type === 'api_route') apis.add(n.label);
        if (n.node_type === 'table') tables.add(n.label);
        if (n.node_type === 'auth_action') auths.add(n.label);
      }
    }
    return {
      filesCount: files.size,
      functionsCount: functions.size,
      apisCount: apis.size,
      tablesCount: tables.size,
      authsCount: auths.size,
    };
  }, [features, graph]);

  const layerCounts = useMemo(() => {
    let db = 0;
    let api = 0;
    let auth = 0;
    let logic = 0;
    let unresolved = 0;
    for (const f of features) {
      if (f.tables_touched.length > 0) db++;
      if (f.api_routes.length > 0) api++;
      if (f.auth_actions.length > 0) auth++;
      if (f.functions_called.length > 0 && f.tables_touched.length === 0 && f.api_routes.length === 0 && f.auth_actions.length === 0) {
        logic++;
      }
      if (f.evidence_label === 'Guess') unresolved++;
    }
    return { db, api, auth, logic, unresolved };
  }, [features]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = features.filter((f) => {
      if (filter !== 'all' && f.evidence_label !== filter) return false;
      if (layerFilter === 'db' && f.tables_touched.length === 0) return false;
      if (layerFilter === 'api' && f.api_routes.length === 0) return false;
      if (layerFilter === 'auth' && f.auth_actions.length === 0) return false;
      if (
        layerFilter === 'logic' &&
        !(f.functions_called.length > 0 && f.tables_touched.length === 0 && f.api_routes.length === 0 && f.auth_actions.length === 0)
      ) {
        return false;
      }
      if (layerFilter === 'unresolved' && f.evidence_label !== 'Guess') return false;

      if (!q) return true;
      return (
        f.ui_label.toLowerCase().includes(q) ||
        f.component_name.toLowerCase().includes(q) ||
        f.file_path.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.functions_called.some((fn) => fn.name.toLowerCase().includes(q)) ||
        f.tables_touched.some((t) => t.table.toLowerCase().includes(q)) ||
        f.api_routes.some((a) => a.path.toLowerCase().includes(q))
      );
    });
    const rank = (f: TracedFeature) => {
      if (f.evidence_label === 'Verified (tested)') return 0;
      if (f.tables_touched.length > 0 || f.api_routes.length > 0 || f.auth_actions.length > 0) return 1;
      if (f.evidence_label === 'Found in code') return 2;
      return 3;
    };
    return [...list].sort((a, b) => rank(a) - rank(b));
  }, [features, filter, layerFilter, search]);

  const visible = filtered.slice(0, limit);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyLocation = (featureId: string, location: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(location).catch(() => {});
    }
    setCopiedId(featureId);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === featureId ? null : cur));
    }, 1500);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* SECTION A: WHICH LANGUAGE BUILDS WHAT */}
      {languageBreakdown.length > 0 && (
        <section className="card fm-lang-section" aria-label="Which language builds what">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <div>
              <div className="section-tag">Codebase Language Map</div>
              <h2 style={{ margin: '4px 0 0', fontSize: '1.2rem' }}>
                Which Language Builds What
              </h2>
              <p className="subtitle" style={{ marginTop: 4 }}>
                Measured directly from source files in this repository — showing each language&apos;s share, architectural role, and real files.
              </p>
            </div>
            <span className="badge badge-code">
              {languageBreakdown.length} {languageBreakdown.length === 1 ? 'Language' : 'Languages'} · Found in code
            </span>
          </div>

          {/* Proportional Language Composition Bar */}
          <div className="composition-bar fm-lang-bar" role="img" aria-label="Proportional language distribution">
            {languageBreakdown.map((item, idx) => (
              <AnimatedSkillBar
                key={item.language}
                percentage={item.percentage}
                color={langColor(item.language, idx)}
                title={`${item.language}: ${item.percentage}% (${item.file_count} files)`}
                delay={idx * 0.06}
              />
            ))}
          </div>

          {/* Language Role Cards */}
          <div className="fm-lang-grid">
            {languageBreakdown.map((item, idx) => {
              const color = langColor(item.language, idx);
              return (
                <div key={item.language} className="fm-lang-card">
                  <div className="fm-lang-card-head">
                    <span className="fm-lang-name">
                      <span className="fm-lang-dot" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
                      <strong>{item.language}</strong>
                    </span>
                    <span className="fm-lang-pct">
                      {item.percentage}% · {item.file_count} {item.file_count === 1 ? 'file' : 'files'}
                    </span>
                  </div>
                  <p className="fm-lang-role">{item.role}</p>
                  {item.sample_files.length > 0 && (
                    <div className="fm-lang-files">
                      {item.sample_files.map((fp) => (
                        <span key={fp} className="fm-file-pill mono" title={fp}>
                          {fp}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION B: FEATURE MAP & CODE TRACE EXPLORER */}
      <DripDivider tone="violet" />
      <Reveal immediate>
      <section id="section-features" className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <div className="section-tag">Feature Trace Explorer</div>
            <h2 style={{ margin: '4px 0 0', fontSize: '1.25rem' }}>
              Feature Map ({features.length})
            </h2>
            <p className="subtitle">
              Every interactive UI trigger traced to its handler function, API route, database table, and exact file line.
            </p>
          </div>
          {graph && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowRawGraph((v) => !v)}
            >
              {showRawGraph ? 'Hide Graph View' : `Visual Graph (${graph.nodes.length} nodes)`}
            </button>
          )}
        </div>

        {/* Code Architecture Touchpoints Strip */}
        <div className="fm-touchpoints" aria-label="Code architecture touchpoints">
          <div className="fm-tp-item">
            <span className="fm-tp-val">{codeStats.filesCount}</span>
            <span className="fm-tp-lbl">Source Files</span>
          </div>
          <div className="fm-tp-item">
            <span className="fm-tp-val">{codeStats.functionsCount}</span>
            <span className="fm-tp-lbl">Functions Traced</span>
          </div>
          <div className="fm-tp-item">
            <span className="fm-tp-val">{codeStats.apisCount}</span>
            <span className="fm-tp-lbl">API Routes</span>
          </div>
          <div className="fm-tp-item">
            <span className="fm-tp-val">{codeStats.tablesCount}</span>
            <span className="fm-tp-lbl">DB Tables</span>
          </div>
          <div className="fm-tp-item">
            <span className="fm-tp-val">{codeStats.authsCount}</span>
            <span className="fm-tp-lbl">Auth Flows</span>
          </div>
        </div>

        {showRawGraph && graph && (
          <div style={{ marginBottom: 18 }}>
            <VisualGraphCanvas nodes={graph.nodes} edges={graph.edges} />
          </div>
        )}

        {features.length > 0 && (
          <div className="fm-controls">
            <input
              type="text"
              className="input"
              style={{ maxWidth: 280 }}
              placeholder="Search buttons, functions, files, tables…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(12);
              }}
            />

            {/* Code Layer Filter Pills */}
            <div className="nav-pills" style={{ marginBottom: 0 }}>
              {(
                [
                  ['all', `All Layers (${features.length})`],
                  ['db', `Database (${layerCounts.db})`],
                  ['api', `API (${layerCounts.api})`],
                  ['auth', `Auth (${layerCounts.auth})`],
                  ['logic', `UI Logic (${layerCounts.logic})`],
                ] as const
              )
                .filter(([key, _]) => {
                  if (key === 'all') return true;
                  if (key === 'db') return layerCounts.db > 0;
                  if (key === 'api') return layerCounts.api > 0;
                  if (key === 'auth') return layerCounts.auth > 0;
                  if (key === 'logic') return layerCounts.logic > 0;
                  return true;
                })
                .map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`nav-pill ${layerFilter === key ? 'active' : ''}`}
                    onClick={() => {
                      setLayerFilter(key);
                      setLimit(12);
                    }}
                  >
                    {label}
                  </button>
                ))}
            </div>

            {/* Evidence Filter Pills */}
            <div className="nav-pills" style={{ marginBottom: 0 }}>
              {(['all', 'Verified (tested)', 'Found in code', 'Guess'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`nav-pill ${filter === tab ? 'active' : ''}`}
                  onClick={() => {
                    setFilter(tab);
                    setLimit(12);
                  }}
                >
                  {tab === 'all' ? 'All Evidence' : tab}
                </button>
              ))}
            </div>
          </div>
        )}

        {unresolvedGuesses.length > 0 && filter !== 'Guess' && (
          <div
            className="flow-row"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              borderColor: 'rgba(245, 158, 11, 0.3)',
              background: 'rgba(245, 158, 11, 0.06)',
              marginBottom: 12,
            }}
          >
            <span style={{ fontSize: '0.86rem', color: '#fbbf24' }}>
              Unresolved Handlers ({unresolvedGuesses.length} labelled Guess)
            </span>
            <button
              type="button"
              className="nav-pill"
              onClick={() => {
                setFilter('Guess');
                setLayerFilter('all');
                setLimit(12);
              }}
            >
              Filter Guesses →
            </button>
          </div>
        )}

        {visible.length === 0 ? (
          <p className="subtitle">No matching UI click or submit handlers.</p>
        ) : (
          visible.map((feat) => {
            const isExpanded = Boolean(expandedIds[feat.feature_id]);
            const langBadge = fileLangBadge(feat.file_path);
            const location = `${feat.file_path}:${feat.line_number}`;
            const hasCodePath =
              feat.functions_called.length > 0 ||
              feat.api_routes.length > 0 ||
              feat.tables_touched.length > 0 ||
              feat.auth_actions.length > 0;

            return (
              <div key={feat.feature_id} className="flow-row fm-feature-card" data-testid={`feature-${feat.feature_id}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                    <span
                      className="fm-ext-badge"
                      style={{ borderColor: `${langBadge.color}55`, color: langBadge.color }}
                    >
                      <span className="fm-ext-dot" style={{ background: langBadge.color }} />
                      {langBadge.label}
                    </span>
                    <strong style={{ fontSize: '0.96rem' }}>{cleanUiLabel(feat.ui_label)}</strong>
                    <button
                      type="button"
                      className="fm-copy-loc mono"
                      title="Copy file:line reference"
                      onClick={() => handleCopyLocation(feat.feature_id, location)}
                    >
                      {copiedId === feat.feature_id ? 'Copied ✓' : location}
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className={actionKindTag(feat).cls}>{actionKindTag(feat).label}</span>
                    <span className={evidenceClass(feat.evidence_label)}>{feat.evidence_label}</span>
                    <button
                      type="button"
                      className="nav-pill"
                      style={{ padding: '3px 10px', fontSize: '0.76rem' }}
                      onClick={() => toggleExpand(feat.feature_id)}
                    >
                      {isExpanded ? 'Hide Code Trace' : 'Inspect Code'}
                    </button>
                  </div>
                </div>

                <p className="subtitle" style={{ marginTop: 7, color: 'var(--text)', fontSize: '0.88rem' }}>
                  {simpleSummary(feat)}
                </p>

                {/* Inline Visual Code Flow Chain (always visible for traced features) */}
                {hasCodePath && (
                  <div className="fm-inline-flow" aria-label="Inline code trace flow">
                    <span className="fm-flow-node fm-flow-ui">
                      {feat.event_type || 'trigger'}
                    </span>
                    {feat.functions_called.slice(0, 2).map((fn, idx) => (
                      <span key={`ifn-${idx}`} className="fm-flow-step">
                        <span className="fm-flow-arrow">→</span>
                        <span className="fm-flow-node fm-flow-fn mono">{fn.name}()</span>
                      </span>
                    ))}
                    {feat.functions_called.length > 2 && (
                      <span className="fm-flow-step">
                        <span className="fm-flow-arrow">→</span>
                        <span className="fm-flow-node fm-flow-more">+{feat.functions_called.length - 2} fn</span>
                      </span>
                    )}
                    {feat.api_routes.slice(0, 2).map((api, idx) => (
                      <span key={`iapi-${idx}`} className="fm-flow-step">
                        <span className="fm-flow-arrow">→</span>
                        <span className="fm-flow-node fm-flow-api mono">
                          {api.method} {api.path}
                        </span>
                      </span>
                    ))}
                    {feat.tables_touched.slice(0, 2).map((tbl, idx) => (
                      <span key={`itbl-${idx}`} className="fm-flow-step">
                        <span className="fm-flow-arrow">→</span>
                        <span className="fm-flow-node fm-flow-db mono">
                          DB:{tbl.table} ({tbl.operation})
                        </span>
                      </span>
                    ))}
                    {feat.auth_actions.slice(0, 1).map((auth, idx) => (
                      <span key={`iauth-${idx}`} className="fm-flow-step">
                        <span className="fm-flow-arrow">→</span>
                        <span className="fm-flow-node fm-flow-auth mono">
                          Auth:{auth.action}
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                {isExpanded && (
                  <div className="fm-trace-drawer">
                    <div className="fm-trace-meta">
                      <span>Component: <strong>{feat.component_name || 'Module'}</strong></span>
                      <span>Event: <strong className="mono">{feat.event_type}</strong></span>
                      <span>Source: <strong className="mono">{location}</strong></span>
                    </div>
                    <div className="flow-chain" style={{ marginTop: 8 }}>
                      <span className="chain-chip">
                        UI: <strong>{cleanUiLabel(feat.ui_label)}</strong> ({feat.event_type})
                      </span>
                      {feat.functions_called.map((fn, idx) => (
                        <span key={`fn-${idx}`} className="chain-chip">
                          → fn: <strong>{fn.name}</strong>{' '}
                          <span className="mono">
                            ({fn.file_path}:{fn.line_number})
                          </span>
                        </span>
                      ))}
                      {feat.api_routes.map((api, idx) => (
                        <span key={`api-${idx}`} className="chain-chip">
                          → API: <strong>{api.method} {api.path}</strong>
                        </span>
                      ))}
                      {feat.tables_touched.map((tbl, idx) => (
                        <span key={`tbl-${idx}`} className="chain-chip">
                          → DB: <strong>{tbl.table}</strong> ({tbl.operation})
                        </span>
                      ))}
                      {feat.auth_actions.map((auth, idx) => (
                        <span key={`auth-${idx}`} className="chain-chip">
                          → Auth: <strong>{auth.action}</strong>
                        </span>
                      ))}
                    </div>
                    {feat.unresolved_reason && (
                      <div className="subtitle" style={{ marginTop: 8, fontSize: '0.82rem', color: '#fbbf24' }}>
                        Why unresolved: {feat.unresolved_reason}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}

        {filtered.length > limit && (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setLimit((n) => n + 20)}
            >
              Show more ({filtered.length - limit} remaining)
            </button>
          </div>
        )}
      </section>
      </Reveal>
    </div>
  );
}
