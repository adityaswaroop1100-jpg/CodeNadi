import { useState } from 'react';
import type { FindingItem, ProjectBrief, ScanGraphResponse, ScanResponse } from '../types';
import { StatusPill } from './ui';

interface ProjectPitchPanelProps {
  scan: ScanResponse;
  graph: ScanGraphResponse | null;
  findings: FindingItem[];
}

const ICON_ONLY_RE = /^[\s✕✖×✓✔→←↑↓☰•·+=\-*/|<>()\[\]{}…!?.,:;]+$/;
const GENERIC_CONTROL_RE = /^(?:button|form|div|span|a|input|select)(?:\s*\([^)]*\))?$/i;

function cleanLabel(raw: string): string {
  return raw
    .replace(/\s*\(onClick\)|\s*\(onSubmit\)/gi, '')
    .replace(/^button$/i, 'Interactive button')
    .trim();
}

const RAW_DOM_LABEL_RE =
  /(?:^document\.|^window\.|^console\.|^localStorage\.|^sessionStorage\.|querySelector|getElementById|^[a-z][a-zA-Z0-9]*[A-Z][a-zA-Z0-9]*$)/;

function isMeaningfulLabel(raw: string): boolean {
  const cleaned = cleanLabel(raw).replace(/\s*\((?:click|submit|change|input|keydown|keyup)\)/gi, '').trim();
  if (cleaned.length < 3 || cleaned.length > 48) return false;
  if (ICON_ONLY_RE.test(cleaned)) return false;
  if (GENERIC_CONTROL_RE.test(cleaned)) return false;
  if (RAW_DOM_LABEL_RE.test(cleaned)) return false;
  if (/^(?:interactive\s+)?\w*button$/i.test(cleaned)) return false;
  return /[A-Za-z0-9]{2,}/.test(cleaned);
}

function humanizeName(name: string): string {
  return (
    name
      .replace(/\.(tsx|ts|jsx|js)$/i, '')
      .replace(/(Page|View|Screen|Component|Modal|Panel)$/i, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[-_]+/g, ' ')
      .trim() || name
  );
}

function buildFallbackBrief(
  scan: ScanResponse,
  graph: ScanGraphResponse | null,
  findings: FindingItem[],
): ProjectBrief {
  const repoSlug = scan.repo_url.split('/').slice(-1)[0].replace(/\.git$/, '') || 'This Project';
  const nodes = graph?.nodes ?? [];
  const routes = nodes.filter((n) => n.node_type === 'route' || n.node_type === 'api_route');
  const components = nodes.filter((n) => n.node_type === 'component');
  const tables = nodes.filter((n) => n.node_type === 'table');
  const tableNames = Array.from(new Set(tables.map((t) => t.label).filter(Boolean)));
  const safeFeatures = Array.isArray(scan.features) ? scan.features : [];
  const safeFrameworks = Array.isArray(scan.frameworks) ? scan.frameworks : [];
  const safeLanguages = Array.isArray(scan.languages) ? scan.languages : [];
  const stackList = safeFrameworks.length > 0 ? safeFrameworks : safeLanguages;
  const stackStr = stackList.slice(0, 4).join(', ') || 'modern web tech';

  const pageNodes = components.filter((c) =>
    /(Page|View|Screen|Dashboard|Home|Login|Admin|Lesson|Course|Editor|Quiz|Arena)$/i.test(c.label),
  );
  const modPool = pageNodes.length > 0 ? pageNodes : components.slice(0, 5);

  const pagesAndModules = modPool.slice(0, 6).map((c) => {
    const compFeats = safeFeatures.filter((f) => f.component_name === c.label);
    const traced = compFeats.filter((f) => f.evidence_label !== 'Guess');
    const actions = Array.from(
      new Set(
        (traced.length > 0 ? traced : compFeats)
          .map((f) => cleanLabel(f.ui_label))
          .filter(isMeaningfulLabel),
      ),
    ).slice(0, 4);
    const modName = humanizeName(c.label);
    return {
      name: modName,
      file_path: c.file_path || '',
      role: `Powers the ${modName} screen with ${compFeats.length} interactive control(s).`,
      sample_actions: actions,
    };
  });

  const actions = Array.from(
    new Set(safeFeatures.map((f) => cleanLabel(f.ui_label)).filter(isMeaningfulLabel)),
  ).slice(0, 6);

  const moduleNames = pagesAndModules.map((m) => m.name);
  const corpus = [repoSlug, ...moduleNames, ...actions, ...tableNames].join(' ').toLowerCase();
  const appKind =
    /lesson|course|quiz|study|learn|practice|diagnosis/.test(corpus)
      ? 'an interactive learning and practice platform'
      : /note|todo|task|board|journal/.test(corpus)
      ? 'a personal productivity and note-taking workspace'
      : /game|play|score|clash|visual|algorithm/.test(corpus)
      ? 'an interactive visualization and challenge app'
      : 'an interactive web application';

  const tagline = `${repoSlug} is ${appKind}.`;

  const whatItDoes =
    `${repoSlug} is ${appKind} ` +
    (moduleNames.length > 0
      ? `structured around ${moduleNames.join(', ')}. `
      : `with ${components.length || 'several'} UI components. `) +
    (actions.length > 0
      ? `Users can interact with features like ${actions.slice(0, 4).map((a) => `"${a}"`).join(', ')}. `
      : '') +
    (tableNames.length > 0
      ? `Data is persisted live in Supabase table(s): ${tableNames.join(', ')}.`
      : 'Interactions update live React state directly in the browser.');

  const howItWorks = [
    `User Interface: ${components.length || 'Multiple'} components across ${routes.length || 1} route(s) handle screen rendering and user input.`,
    `Action & Logic Flow: CodeNadi traced ${scan.pulse_traced} of ${safeFeatures.length} UI handlers to functions or state updates in source files.`,
    tableNames.length > 0
      ? `Data Persistence: Connected to Supabase table(s): ${tableNames.join(', ')}.`
      : 'State & Execution: User actions update live browser state without an external database.',
  ].join('\n');

  const techHighlights = stackList.slice(0, 5).map((fw) => ({
    name: fw,
    purpose:
      fw === 'Supabase' && tableNames.length > 0
        ? `Stores and queries application data across ${tableNames.join(', ')}.`
        : `Core ${fw} layer detected in the repository.`,
  }));

  const keyCapabilities = safeFeatures
    .filter((f) => isMeaningfulLabel(f.ui_label))
    .slice(0, 5)
    .map((f) => `${cleanLabel(f.ui_label)} (${humanizeName(f.component_name || 'App')})`);

  const hook = `Hi everyone, we built ${repoSlug} — ${appKind}.`;
  const solution =
    moduleNames.length > 0 && actions.length > 0
      ? `It brings ${moduleNames.slice(0, 3).join(', ')} together so users can ${actions.slice(0, 3).map((a) => a.toLowerCase()).join(', ')} in one smooth flow.`
      : whatItDoes;
  const architecture =
    tableNames.length > 0
      ? `Every interaction flows from the UI to ${tableNames.join(', ')} in Supabase.`
      : `Everything runs responsively in the browser across ${pagesAndModules.length || components.length || 'multiple'} interactive screens.`;
  const proof =
    scan.pulse_verified > 0
      ? `We verified ${scan.pulse_verified} live flow(s) in Playwright and traced ${scan.pulse_traced} code paths (${findings.length} security note(s)).`
      : `We traced ${scan.pulse_traced} interactive code paths across the codebase so every core workflow is ready to demo.`;

  return {
    project_name: repoSlug,
    tagline,
    what_it_does: whatItDoes,
    how_it_works: howItWorks,
    pages_and_modules: pagesAndModules,
    tech_highlights: techHighlights,
    key_capabilities: keyCapabilities,
    pitch_sections: { hook, solution, architecture, proof },
    full_pitch: `${hook}\n\n${solution}\n\n${architecture}\n\n${proof}`,
  };
}

export function ProjectPitchPanel({ scan, graph, findings }: ProjectPitchPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const safeFeatures = Array.isArray(scan.features) ? scan.features : [];
  const safeFindings = Array.isArray(findings) ? findings : [];
  const brief = scan.project_brief ?? buildFallbackBrief(scan, graph, safeFindings);
  const nodes = graph?.nodes ?? [];
  const tables = nodes.filter((n) => n.node_type === 'table');

  const tracedFeatures = safeFeatures.filter((f) => f.evidence_label !== 'Guess');
  const pool = tracedFeatures.length > 0 ? tracedFeatures : safeFeatures;
  const meaningful = pool.filter((f) => isMeaningfulLabel(f.ui_label));
  const seenLabels = new Set<string>();
  const topFeatures: typeof pool = [];
  for (const f of meaningful) {
    const lbl = cleanLabel(f.ui_label);
    if (!lbl || seenLabels.has(lbl)) continue;
    seenLabels.add(lbl);
    topFeatures.push(f);
    if (topFeatures.length >= 4) break;
  }

  const safeFrameworks = Array.isArray(scan.frameworks) ? scan.frameworks : [];
  const safeLanguages = Array.isArray(scan.languages) ? scan.languages : [];
  const stackNames = safeFrameworks.length > 0 ? safeFrameworks : safeLanguages;
  const stackStr = stackNames.slice(0, 4).join(', ') || 'modern web tech';

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // clipboard unavailable in test/non-https
    }
  };

  const fullSummaryToCopy = [
    `${brief.project_name} — ${brief.tagline}`,
    '',
    'What This Project Does:',
    brief.what_it_does,
    '',
    ...(brief.key_capabilities.length > 0 ? ['What Users Can Do:', ...brief.key_capabilities.map((c) => `- ${c}`), ''] : []),
    'How It Works:',
    brief.how_it_works,
  ].join('\n');

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {/* 1. Clear Project Understanding */}
      <section className="card" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ maxWidth: '68ch' }}>
            <div className="section-tag">Project Summary</div>
            <h2 style={{ margin: '6px 0 6px', fontSize: '1.42rem', letterSpacing: '-0.02em' }}>
              {brief.project_name}
            </h2>
            <p style={{ margin: 0, fontSize: '1rem', lineHeight: 1.55, color: '#7dd3fc', fontWeight: 500 }}>
              {brief.tagline}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => copyText('summary', fullSummaryToCopy)}
          >
            {copiedKey === 'summary' ? 'Copied!' : 'Copy Summary'}
          </button>
        </div>

        <div
          className="flow-row"
          style={{
            marginTop: 18,
            padding: '18px 20px',
            borderColor: 'rgba(56, 189, 248, 0.25)',
            background: 'rgba(56, 189, 248, 0.05)',
          }}
        >
          <div className="pulse-label" style={{ color: '#38bdf8', marginBottom: 8 }}>
            What This Project Does
          </div>
          {brief.what_it_does.split('\n\n').map((para, idx) => (
            <p
              key={idx}
              style={{
                margin: idx === 0 ? 0 : '10px 0 0',
                maxWidth: '74ch',
                fontSize: '0.96rem',
                lineHeight: 1.76,
                color: 'var(--text)',
              }}
            >
              {para}
            </p>
          ))}
        </div>

        {/* What Users Can Do */}
        {brief.key_capabilities.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: '0.98rem' }}>What Users Can Do</h3>
            <div style={{ display: 'grid', gap: 8 }}>
              {brief.key_capabilities.map((cap, idx) => (
                <div key={idx} className="rule-row">
                  <StatusPill tone="emerald">{idx + 1}</StatusPill>
                  <span style={{ lineHeight: 1.55 }}>{cap}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pages & Modules */}
        {brief.pages_and_modules.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: '0.98rem' }}>Pages &amp; Core Modules</h3>
            <div className="stack-grid">
              {brief.pages_and_modules.map((mod) => (
                <div key={`${mod.name}-${mod.file_path}`} className="flow-row" style={{ marginBottom: 0, padding: '14px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: '0.95rem' }}>{mod.name}</strong>
                    {mod.file_path && <StatusPill tone="cyan">{mod.file_path.split('/').slice(-1)[0]}</StatusPill>}
                  </div>
                  <p className="subtitle" style={{ margin: '8px 0 0', fontSize: '0.88rem', color: 'var(--text)', lineHeight: 1.58 }}>
                    {mod.role}
                  </p>
                  {mod.sample_actions.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                      {mod.sample_actions.map((act) => (
                        <span key={act} className="pill" style={{ fontSize: '0.75rem', padding: '2px 8px' }}>
                          {act}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* How It Works */}
        <div style={{ marginTop: 20 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: '0.98rem' }}>How It Works End-to-End</h3>
          <div className="flow-row" style={{ marginBottom: 14, padding: '16px 18px' }}>
            {brief.how_it_works.split('\n').map((line, i) => {
              const [head, ...rest] = line.split(':');
              return (
                <p
                  key={i}
                  style={{
                    margin: i === 0 ? 0 : '10px 0 0',
                    maxWidth: '74ch',
                    fontSize: '0.92rem',
                    lineHeight: 1.68,
                    color: 'var(--text)',
                  }}
                >
                  {rest.length > 0 ? (
                    <>
                      <strong style={{ color: '#86efac' }}>{head}:</strong>
                      {rest.join(':')}
                    </>
                  ) : (
                    line
                  )}
                </p>
              );
            })}
          </div>

          {brief.tech_highlights.length > 0 && (
            <div className="stack-grid">
              {brief.tech_highlights.map((th) => (
                <div key={th.name} className="flow-row" style={{ marginBottom: 0 }}>
                  <div className="pulse-label">{th.name}</div>
                  <div style={{ marginTop: 6, fontSize: '0.87rem', lineHeight: 1.55, color: 'var(--text)' }}>
                    {th.purpose}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 2. Conversational Hackathon Pitch */}
      <section className="card" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div className="section-tag">Hackathon Pitch</div>
            <h2 style={{ margin: '4px 0 0', fontSize: '1.28rem' }}>Structured Pitch &amp; Demo Script</h2>
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => copyText('pitch', brief.full_pitch)}
          >
            {copiedKey === 'pitch' ? 'Copied Pitch!' : 'Copy Full Pitch'}
          </button>
        </div>

        <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
          {[
            { num: '1. The Hook', text: brief.pitch_sections.hook, accent: '#4ade80', bg: 'rgba(34, 197, 94, 0.06)', border: 'rgba(34, 197, 94, 0.30)' },
            { num: '2. What It Does', text: brief.pitch_sections.solution, accent: '#38bdf8', bg: 'rgba(56, 189, 248, 0.05)', border: 'rgba(56, 189, 248, 0.25)' },
            { num: '3. How It Works', text: brief.pitch_sections.architecture, accent: '#a78bfa', bg: 'rgba(167, 139, 250, 0.05)', border: 'rgba(167, 139, 250, 0.25)' },
            { num: '4. Live Proof', text: brief.pitch_sections.proof, accent: '#f59e0b', bg: 'rgba(245, 158, 11, 0.05)', border: 'rgba(245, 158, 11, 0.25)' },
          ].map((beat) => (
            <div
              key={beat.num}
              className="flow-row"
              style={{
                marginBottom: 0,
                padding: '15px 18px',
                borderColor: beat.border,
                background: beat.bg,
              }}
            >
              <div className="section-tag" style={{ color: beat.accent, marginBottom: 6 }}>
                {beat.num}
              </div>
              <p style={{ margin: 0, maxWidth: '74ch', fontSize: '0.95rem', lineHeight: 1.72, color: 'var(--text)' }}>
                {beat.text}
              </p>
            </div>
          ))}
        </div>

        <h3 style={{ margin: '20px 0 10px', fontSize: '0.98rem' }}>4-Step Live Demo</h3>
        <div className="pipeline-grid">
          <div className="pipeline-step">
            <div className="pipeline-num">1</div>
            <strong>Show the Problem</strong>
            <p className="subtitle">Open {brief.project_name} and share who it helps in one sentence.</p>
          </div>
          <div className="pipeline-step">
            <div className="pipeline-num">2</div>
            <strong>Demo Core Flow</strong>
            <p className="subtitle">
              {topFeatures[0]
                ? `Trigger "${cleanLabel(topFeatures[0].ui_label)}" in ${humanizeName(topFeatures[0].component_name || 'the app')}.`
                : 'Walk through the main user workflow.'}
            </p>
          </div>
          <div className="pipeline-step">
            <div className="pipeline-num">3</div>
            <strong>Explain Architecture</strong>
            <p className="subtitle">
              Show how {stackStr} connects UI actions{tables.length > 0 ? ` to ${tables[0].label}.` : ' cleanly.'}
            </p>
          </div>
          <div className="pipeline-step">
            <div className="pipeline-num">4</div>
            <strong>Share Proof</strong>
            <p className="subtitle">
              Point to {scan.pulse_verified} live-tested flow(s) and {scan.pulse_traced} traced code paths.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Simple Judge Q&A */}
      <section className="card" style={{ marginBottom: 0 }}>
        <div className="section-tag">Judge Q&amp;A Prep</div>
        <h2 style={{ margin: '4px 0 14px', fontSize: '1.25rem' }}>Simple Answers to Likely Questions</h2>

        {topFeatures.length === 0 ? (
          <p className="subtitle">Scan a repo with interactive buttons or forms to generate Judge Q&amp;A.</p>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {topFeatures.map((f) => {
              const simpleAnswer =
                f.tables_touched.length > 0
                  ? `It runs ${f.functions_called[0]?.name || 'the handler'} and ${f.tables_touched[0].operation}s data in the "${f.tables_touched[0].table}" table.`
                  : f.functions_called.length > 0
                  ? `It calls ${f.functions_called[0].name} to update the app state and refresh the screen.`
                  : `It triggers the ${cleanLabel(f.ui_label)} interaction directly in ${f.component_name}.`;

              return (
                <div key={f.feature_id} className="flow-row" style={{ marginBottom: 0, padding: '14px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <strong style={{ fontSize: '0.94rem' }}>
                      What happens when a user clicks &ldquo;{cleanLabel(f.ui_label)}&rdquo;?
                    </strong>
                    <StatusPill tone="cyan">{f.file_path}:{f.line_number}</StatusPill>
                  </div>
                  <p className="subtitle" style={{ marginTop: 8, fontSize: '0.9rem', color: 'var(--text)', lineHeight: 1.6 }}>
                    {simpleAnswer}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
