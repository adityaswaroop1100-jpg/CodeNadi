import { useMemo, useState } from 'react';
import type { EvidenceLabel, ScanGraphResponse, TracedFeature } from '../types';
import { VisualGraphCanvas } from './VisualGraphCanvas';

interface FeatureMapProps {
  features: TracedFeature[];
  unresolvedGuesses: TracedFeature[];
  graph: ScanGraphResponse | null;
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

export function FeatureMap({ features, unresolvedGuesses, graph }: FeatureMapProps) {
  const [showRawGraph, setShowRawGraph] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<'all' | 'Verified (tested)' | 'Found in code' | 'Guess'>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(10);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = features.filter((f) => {
      if (filter !== 'all' && f.evidence_label !== filter) return false;
      if (!q) return true;
      return (
        f.ui_label.toLowerCase().includes(q) ||
        f.component_name.toLowerCase().includes(q) ||
        f.file_path.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q)
      );
    });
    const rank = (f: TracedFeature) => {
      if (f.evidence_label === 'Verified (tested)') return 0;
      if (f.evidence_label === 'Found in code') return 1;
      return 2;
    };
    return [...list].sort((a, b) => rank(a) - rank(b));
  }, [features, filter, search]);

  const visible = filtered.slice(0, limit);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section id="section-features" className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <div className="section-tag">Feature Trace Explorer</div>
          <h2 style={{ margin: '4px 0 0', fontSize: '1.25rem' }}>
            Feature Map ({features.length})
          </h2>
          <p className="subtitle">
            Each interactive button or form in your app, explained simply. Click Details on any row to inspect the code trace.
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

      {showRawGraph && graph && (
        <div style={{ marginBottom: 18 }}>
          <VisualGraphCanvas nodes={graph.nodes} edges={graph.edges} />
        </div>
      )}

      {features.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 14 }}>
          <input
            type="text"
            className="input"
            style={{ maxWidth: 250 }}
            placeholder="Search buttons, files, tables…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(10);
            }}
          />
          <div className="nav-pills" style={{ marginBottom: 0 }}>
            {(['all', 'Verified (tested)', 'Found in code', 'Guess'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={`nav-pill ${filter === tab ? 'active' : ''}`}
                onClick={() => {
                  setFilter(tab);
                  setLimit(10);
                }}
              >
                {tab === 'all' ? `All (${features.length})` : tab}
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
              setLimit(10);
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
          return (
            <div key={feat.feature_id} className="flow-row" data-testid={`feature-${feat.feature_id}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: '0.96rem' }}>{cleanUiLabel(feat.ui_label)}</strong>{' '}
                  <span className="mono">
                    {feat.file_path}:{feat.line_number}
                  </span>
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
                    {isExpanded ? 'Hide Trace' : 'Details'}
                  </button>
                </div>
              </div>

              <p className="subtitle" style={{ marginTop: 6, color: 'var(--text)', fontSize: '0.88rem' }}>
                {simpleSummary(feat)}
              </p>

              {isExpanded && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <div className="flow-chain" style={{ marginTop: 0 }}>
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
                    <div className="subtitle" style={{ marginTop: 8, fontSize: '0.82rem' }}>
                      Note: {feat.unresolved_reason}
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
  );
}
