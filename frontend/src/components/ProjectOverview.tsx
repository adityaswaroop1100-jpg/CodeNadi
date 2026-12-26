import type { ScanGraphResponse, ScanResponse } from '../types';
import { AnimatedSkillBar } from './motion';
import { VisualGraphCanvas } from './VisualGraphCanvas';

interface ProjectOverviewProps {
  scan: ScanResponse;
  graph: ScanGraphResponse | null;
  onNavigate?: (page: 'features' | 'tests' | 'viva' | 'security') => void;
}

const TECH_PURPOSE_MAP: Record<string, string> = {
  React: 'Builds interactive UI components, buttons, forms, and screen state.',
  'Next.js': 'Full-stack React framework providing page routing, SSR, and API routes.',
  'Next.js App Router': 'File-based routing using app/**/page and app/api/**/route.',
  'Next.js Pages Router': 'File-based routing using pages/**.',
  Vite: 'Fast dev server and bundler for the frontend.',
  Supabase: 'Backend database (Postgres), REST API, and user authentication.',
  'Tailwind CSS': 'Utility-first CSS framework for styling the interface.',
  'Web (JS/HTML)': 'Browser-based HTML structure and JavaScript interactivity.',
  TypeScript: 'Typed JavaScript for safer component and API logic.',
  JavaScript: 'Client/server scripting for UI events and data handling.',
  HTML: 'Page structure, forms, buttons, and semantic layout.',
  CSS: 'Visual styling, layout, and responsive design.',
  SQL: 'Database table definitions and Row Level Security (RLS) migrations.',
  Python: 'Supporting backend scripts or server logic.',
};

export function ProjectOverview({ scan, graph, onNavigate }: ProjectOverviewProps) {
  const nodes = graph?.nodes ?? [];
  const routes = nodes.filter((n) => n.node_type === 'route' || n.node_type === 'api_route');
  const components = nodes.filter((n) => n.node_type === 'component');
  const tables = nodes.filter((n) => n.node_type === 'table');
  const functions = nodes.filter((n) => n.node_type === 'function');
  const auths = nodes.filter((n) => n.node_type === 'auth_action');

  const tracedCount = scan.features.filter((f) => f.evidence_label !== 'Guess').length;
  const guessCount = scan.unresolved_guesses.length;
  const hasBackend = tables.length > 0 || auths.length > 0 || routes.some((r) => r.node_type === 'api_route');

  const langBreakdown = scan.project_brief?.language_breakdown ?? [];

  const techItems = [
    ...scan.frameworks.map((fw) => ({
      name: fw,
      kind: 'Framework / Tool',
      purpose: TECH_PURPOSE_MAP[fw] || 'Supporting library or framework detected in package.json.',
      evidence: scan.evidence.find((e) => e.name === fw),
      sampleFiles: [] as string[],
      pctLabel: '',
    })),
    ...(langBreakdown.length > 0
      ? langBreakdown.map((lb) => ({
          name: lb.language,
          kind: `Language · ${lb.percentage}%`,
          purpose: lb.role,
          evidence: undefined,
          sampleFiles: lb.sample_files,
          pctLabel: `${lb.file_count} ${lb.file_count === 1 ? 'file' : 'files'}`,
        }))
      : scan.languages.map((lang) => ({
          name: lang,
          kind: 'Language',
          purpose: TECH_PURPOSE_MAP[lang] || 'Source language detected in the repository.',
          evidence: undefined,
          sampleFiles: [] as string[],
          pctLabel: '',
        }))),
  ];

  return (
    <>
      {/* SECTION 1: Summary & Tech Stack Purpose */}
      <section id="section-stack" className="card">
        <div className="section-tag">Section 1 · Overview &amp; Tech Stack</div>
        <h2 style={{ margin: '4px 0 6px', fontSize: '1.28rem' }}>
          What This Project Uses &amp; Why
        </h2>
        <p className="subtitle" style={{ marginBottom: 10 }}>
          Plain-language summary of <strong>{scan.repo_url.split('/').slice(-2).join('/')}</strong>:{' '}
          {scan.features.length} UI action(s) found ({tracedCount} traced, {guessCount} labelled Guess),{' '}
          {routes.length} route(s), {components.length} component(s), and{' '}
          {tables.length > 0 ? `${tables.length} database table(s)` : 'no database tables (client-side app)'}.
        </p>

        {(langBreakdown.length > 0 || scan.languages.length > 0) && (
          <div style={{ marginBottom: 14 }}>
            <div className="composition-bar" aria-label="Detected languages bar">
              {(langBreakdown.length > 0
                ? langBreakdown
                : scan.languages.map((lang) => ({
                    language: lang,
                    percentage: Math.round(100 / scan.languages.length),
                    file_count: 0,
                  }))
              ).map((item, idx) => {
                const colors = ['#a3ff12', '#8b5cf6', '#c4b5fd', '#f59e0b', '#ec4899', '#14b8a6'];
                return (
                  <AnimatedSkillBar
                    key={item.language}
                    percentage={item.percentage}
                    color={colors[idx % colors.length]}
                    title={
                      item.file_count
                        ? `${item.language}: ${item.percentage}% (${item.file_count} files)`
                        : item.language
                    }
                    delay={idx * 0.06}
                  />
                );
              })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: '0.78rem', color: 'var(--muted)' }}>
              {(langBreakdown.length > 0
                ? langBreakdown
                : scan.languages.map((lang) => ({ language: lang, percentage: 0, file_count: 0 }))
              ).map((item, idx) => {
                const colors = ['#38bdf8', '#22c55e', '#a78bfa', '#f59e0b', '#ec4899', '#14b8a6'];
                return (
                  <span key={item.language} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: colors[idx % colors.length] }} />
                    {item.language}
                    {item.percentage > 0 ? ` (${item.percentage}%)` : ''}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div className="stack-grid">
          {techItems.map((item) => (
            <div key={`${item.kind}-${item.name}`} className="flow-row" style={{ marginBottom: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong>{item.name}</strong>
                <span className="badge badge-code">{item.kind}</span>
              </div>
              <p style={{ margin: '7px 0 0', fontSize: '0.88rem', color: 'var(--text)' }}>
                {item.purpose}
              </p>
              {item.evidence && (
                <div className="mono" style={{ marginTop: 6 }}>
                  Found in {item.evidence.file_path}:{item.evidence.line_number}
                </div>
              )}
              {item.sampleFiles.length > 0 && (
                <div className="fm-lang-files" style={{ marginTop: 8 }}>
                  {item.sampleFiles.map((fp) => (
                    <span key={fp} className="fm-file-pill mono" title={fp}>
                      {fp}
                    </span>
                  ))}
                </div>
              )}
              {!item.evidence && !item.sampleFiles.length && item.pctLabel && (
                <div className="mono" style={{ marginTop: 6 }}>{item.pctLabel}</div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 2: How It Works & Produces Output (Visual SVG Architecture Flow) */}
      <section id="section-how" className="card">
        <div className="section-tag">Section 2 · Architecture &amp; Data Flow</div>
        <h2 style={{ margin: '4px 0 6px', fontSize: '1.28rem' }}>
          How It Works &amp; Produces Output
        </h2>
        <p className="subtitle" style={{ marginBottom: 16 }}>
          {hasBackend
            ? 'Live request & data flow traced from your UI controls through functions and APIs to Supabase tables.'
            : 'Client-side execution flow traced from your UI controls through JavaScript/React logic to live screen updates.'}
        </p>

        {graph && graph.nodes.length > 0 && (
          <VisualGraphCanvas nodes={graph.nodes} edges={graph.edges} />
        )}

        <div className="pipeline-svg-wrap">
          <svg
            viewBox="0 0 860 150"
            width="100%"
            height="150"
            role="img"
            aria-label="Architecture flow diagram from UI Input to Visible Output"
            style={{ minWidth: 640, display: 'block' }}
          >
            <defs>
              <linearGradient id="nodeGlow1" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1e293b" />
                <stop offset="100%" stopColor="#0f172a" />
              </linearGradient>
              <marker id="arrowHead" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,0 L8,4 L0,8 Z" fill="#38bdf8" />
              </marker>
            </defs>

            {/* Animated connector lines */}
            <line x1="185" y1="75" x2="232" y2="75" stroke="#38bdf8" strokeWidth="2.5" className="svg-flow-line" markerEnd="url(#arrowHead)" />
            <line x1="405" y1="75" x2="452" y2="75" stroke="#38bdf8" strokeWidth="2.5" className="svg-flow-line" markerEnd="url(#arrowHead)" />
            <line x1="625" y1="75" x2="672" y2="75" stroke="#22c55e" strokeWidth="2.5" className="svg-flow-line" markerEnd="url(#arrowHead)" />

            {/* Node 1: UI Layer */}
            <rect x="10" y="20" width="175" height="110" rx="12" fill="url(#nodeGlow1)" stroke="#38bdf8" strokeOpacity="0.55" />
            <text x="26" y="46" fill="#38bdf8" fontSize="11" fontWeight="700">1. UI LAYER</text>
            <text x="26" y="72" fill="#f8fafc" fontSize="15" fontWeight="700">{scan.features.length} Controls</text>
            <text x="26" y="96" fill="#94a3b8" fontSize="11">{components.length} components</text>
            <text x="26" y="114" fill="#94a3b8" fontSize="11">Buttons &amp; forms</text>

            {/* Node 2: Handler & Logic */}
            <rect x="235" y="20" width="170" height="110" rx="12" fill="url(#nodeGlow1)" stroke="#a78bfa" strokeOpacity="0.55" />
            <text x="251" y="46" fill="#a78bfa" fontSize="11" fontWeight="700">2. LOGIC LAYER</text>
            <text x="251" y="72" fill="#f8fafc" fontSize="15" fontWeight="700">{functions.length} Functions</text>
            <text x="251" y="96" fill="#94a3b8" fontSize="11">{tracedCount} traced paths</text>
            <text x="251" y="114" fill="#94a3b8" fontSize="11">Event handlers</text>

            {/* Node 3: Data / API */}
            <rect x="455" y="20" width="170" height="110" rx="12" fill="url(#nodeGlow1)" stroke="#f59e0b" strokeOpacity="0.55" />
            <text x="471" y="46" fill="#fbbf24" fontSize="11" fontWeight="700">3. {hasBackend ? 'DATA & API' : 'BROWSER STATE'}</text>
            <text x="471" y="72" fill="#f8fafc" fontSize="15" fontWeight="700">
              {hasBackend ? `${tables.length} Tables` : `${routes.length || 1} View(s)`}
            </text>
            <text x="471" y="96" fill="#94a3b8" fontSize="11">
              {hasBackend ? `${routes.filter((r) => r.node_type === 'api_route').length} API routes` : 'Local state / DOM'}
            </text>
            <text x="471" y="114" fill="#94a3b8" fontSize="11">
              {auths.length > 0 ? `${auths.length} auth call(s)` : 'Live execution'}
            </text>

            {/* Node 4: Output */}
            <rect x="675" y="20" width="175" height="110" rx="12" fill="url(#nodeGlow1)" stroke="#22c55e" strokeOpacity="0.6" />
            <text x="691" y="46" fill="#4ade80" fontSize="11" fontWeight="700">4. LIVE OUTPUT</text>
            <text x="691" y="72" fill="#f8fafc" fontSize="15" fontWeight="700">{scan.pulse_verified} Verified</text>
            <text x="691" y="96" fill="#94a3b8" fontSize="11">DOM &amp; UI updates</text>
            <text x="691" y="114" fill="#94a3b8" fontSize="11">Zero console errors</text>
          </svg>
        </div>
      </section>

      {/* SECTION 3: Important Things Used */}
      <section id="section-parts" className="card">
        <div className="section-tag">Section 3 · Key Building Blocks</div>
        <h2 style={{ margin: '4px 0 6px', fontSize: '1.25rem' }}>
          Important Things Used in This App
        </h2>
        <p className="subtitle" style={{ marginBottom: 16 }}>
          A clean breakdown of the main pages, UI sections, functions, and data tables.
        </p>

        <div className="stack-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          <div className="flow-row" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Pages &amp; Routes</strong>
              <span className="badge badge-code">{routes.length}</span>
            </div>
            <ul className="clean-list">
              {routes.length === 0 ? (
                <li>Single-page app (/)</li>
              ) : (
                routes.slice(0, 4).map((r) => <li key={r.node_key}>{r.label}</li>)
              )}
              {routes.length > 4 && <li className="muted-more">+{routes.length - 4} more</li>}
            </ul>
          </div>

          <div className="flow-row" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>UI Components</strong>
              <span className="badge badge-code">{components.length}</span>
            </div>
            <ul className="clean-list">
              {components.length === 0 ? (
                <li>HTML / JS controls</li>
              ) : (
                components.slice(0, 4).map((c) => <li key={c.node_key}>{c.label}</li>)
              )}
              {components.length > 4 && <li className="muted-more">+{components.length - 4} more</li>}
            </ul>
          </div>

          <div className="flow-row" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Core Functions</strong>
              <span className="badge badge-code">{functions.length}</span>
            </div>
            <ul className="clean-list">
              {functions.length === 0 ? (
                <li>Inline event handlers</li>
              ) : (
                functions.slice(0, 4).map((fn) => <li key={fn.node_key}>{fn.label}</li>)
              )}
              {functions.length > 4 && <li className="muted-more">+{functions.length - 4} more</li>}
            </ul>
          </div>

          <div className="flow-row" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Database &amp; Auth</strong>
              <span className="badge badge-verified">{tables.length + auths.length}</span>
            </div>
            <ul className="clean-list">
              {tables.length === 0 && auths.length === 0 ? (
                <li>Browser state only (no database tables)</li>
              ) : (
                <>
                  {tables.slice(0, 4).map((t) => <li key={t.node_key}>Table: {t.label}</li>)}
                  {auths.slice(0, 2).map((a) => <li key={a.node_key}>Auth: {a.label}</li>)}
                </>
              )}
            </ul>
          </div>
        </div>

        {onNavigate && (
          <div className="quick-actions-grid">
            <button type="button" className="quick-action-btn" onClick={() => onNavigate('features')}>
              <div>
                <div className="section-tag">Next</div>
                <strong>Explore Feature Map</strong>
              </div>
              <span>→</span>
            </button>
            <button type="button" className="quick-action-btn" onClick={() => onNavigate('tests')}>
              <div>
                <div className="section-tag">Verify</div>
                <strong>Run Live Tests</strong>
              </div>
              <span>→</span>
            </button>
            <button type="button" className="quick-action-btn" onClick={() => onNavigate('viva')}>
              <div>
                <div className="section-tag">Quiz</div>
                <strong>Take Viva Quiz</strong>
              </div>
              <span>→</span>
            </button>
            <button type="button" className="quick-action-btn" onClick={() => onNavigate('security')}>
              <div>
                <div className="section-tag">Audit</div>
                <strong>Security &amp; Fix Prompts</strong>
              </div>
              <span>→</span>
            </button>
          </div>
        )}
      </section>
    </>
  );
}
