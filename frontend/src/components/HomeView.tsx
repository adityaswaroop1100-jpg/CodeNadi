import { useRef } from 'react';
import type { ScanResponse } from '../types';
import { HeroIllustration } from './HeroIllustration';
import { Icon, StatusPill } from './ui';

interface HomeViewProps {
  repoUrl: string;
  liveUrl: string;
  ownershipConfirmed: boolean;
  scanning: boolean;
  scanError: string | null;
  recentScans: ScanResponse[];
  onRepoUrlChange: (v: string) => void;
  onLiveUrlChange: (v: string) => void;
  onOwnershipChange: (v: boolean) => void;
  onStartScan: (e: React.FormEvent) => void;
  onTryDemo: () => void;
  onOpenScan: (scanId: number) => void;
  onNavigate: (tab: 'scans' | 'playground' | 'quizzes' | 'learn') => void;
}

export function HomeView({
  repoUrl,
  liveUrl,
  ownershipConfirmed,
  scanning,
  scanError,
  recentScans,
  onRepoUrlChange,
  onLiveUrlChange,
  onOwnershipChange,
  onStartScan,
  onTryDemo,
  onOpenScan,
  onNavigate,
}: HomeViewProps) {
  const repoInputRef = useRef<HTMLInputElement>(null);

  const focusScanner = () => {
    repoInputRef.current?.focus();
    repoInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Deduplicate recent scans by repo_url so Home shows distinct recent projects
  const uniqueRecentScans = (() => {
    const seen = new Set<string>();
    const out: ScanResponse[] = [];
    for (const s of recentScans) {
      if (!seen.has(s.repo_url)) {
        seen.add(s.repo_url);
        out.push(s);
      }
      if (out.length >= 4) break;
    }
    return out;
  })();

  // Real activity metrics derived from actual scans (zero fake numbers)
  const totalScans = recentScans.length;
  const totalVerified = recentScans.reduce((acc, s) => acc + (s.pulse_verified || 0), 0);
  const totalViva = recentScans.reduce((acc, s) => acc + (s.pulse_viva || 0), 0);

  const sparkData = (() => {
    const ordered = [...recentScans].reverse().slice(-10);
    if (ordered.length === 0) return null;
    const vals = ordered.map(
      (s) => (s.features_count ?? 0) + (s.pulse_traced || 0) + (s.pulse_verified || 0),
    );
    const maxVal = Math.max(1, ...vals);
    const pts = ordered.map((_, idx) => {
      const x = ordered.length === 1 ? 140 : 8 + (idx * 264) / (ordered.length - 1);
      const y = 48 - (vals[idx] / maxVal) * 36;
      return { x, y };
    });
    const linePoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPoints = `8,52 ${linePoints} ${pts[pts.length - 1].x.toFixed(1)},52`;
    const last = pts[pts.length - 1];
    return { linePoints, areaPoints, last };
  })();

  return (
    <div>
      {/* 1. Hero (compact so the scanner sits completely above the fold) */}
      <section className="hero-banner" style={{ padding: '22px 26px', marginBottom: 16 }}>
        <div>
          <div className="hero-badge">
            <Icon name="spark" size={13} />
            Deterministic App Intelligence
          </div>
          <h2 className="hero-title" style={{ fontSize: '1.85rem', marginTop: 8 }}>
            Turn Any Project into <span className="hero-title-accent">Understanding</span>
          </h2>
          <p className="subtitle" style={{ marginTop: 8, maxWidth: 500, fontSize: '0.92rem' }}>
            Paste your GitHub link below to trace UI actions to your database, test live browser flows, and check your understanding.
          </p>
          <div className="hero-actions" style={{ marginTop: 14 }}>
            <button type="button" className="btn" onClick={focusScanner}>
              <Icon name="plus" size={15} />
              Paste GitHub Link ↓
            </button>
            <button type="button" className="btn btn-secondary" onClick={onTryDemo}>
              <Icon name="play" size={14} />
              Try a Demo
            </button>
          </div>
        </div>
        <HeroIllustration />
      </section>

      {/* 2. Repository Scanner — Primary Action, Above the Fold */}
      <section className="card scanner-card">
        <div className="scanner-watermark" aria-hidden="true">
          <Icon name="github" size={110} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12, position: 'relative', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="brand-mark" style={{ background: 'rgba(0, 230, 118, 0.16)', borderColor: 'rgba(0, 230, 118, 0.45)', color: 'var(--emerald-bright)' }}>
              <Icon name="github" size={18} />
            </div>
            <div>
              <div className="section-tag" style={{ color: 'var(--emerald-bright)' }}>Repository Scanner</div>
              <h3 style={{ margin: '2px 0 0', fontSize: '1.18rem' }}>Scan a GitHub Project</h3>
            </div>
          </div>
          <StatusPill tone="emerald">Static parsing only · Zero code execution</StatusPill>
        </div>

        <div className="scanner-steps-bar" aria-label="Scan progress steps">
          <span className={`scanner-step-chip ${repoUrl.trim() ? 'done' : ''}`}>
            {repoUrl.trim() ? '✓' : '1'} Paste GitHub URL
          </span>
          <span>→</span>
          <span className={`scanner-step-chip ${ownershipConfirmed ? 'done' : ''}`}>
            {ownershipConfirmed ? '✓' : '2'} Confirm ownership
          </span>
          <span>→</span>
          <span className="scanner-step-chip">3 Inspect Feature Map &amp; Viva</span>
        </div>

        <form onSubmit={onStartScan} className="form-grid" style={{ position: 'relative' }}>
          <div className="scanner-inputs-row">
            <div>
              <label className="subtitle" htmlFor="repo-url" style={{ color: 'var(--text)', fontWeight: 600 }}>
                Public GitHub Repository URL *
              </label>
              <div className="input-with-icon" style={{ borderColor: repoUrl.trim() ? 'rgba(0, 230, 118, 0.5)' : 'rgba(0, 230, 118, 0.3)' }}>
                <Icon name="code" size={15} />
                <input
                  ref={repoInputRef}
                  id="repo-url"
                  className="input-inner"
                  type="text"
                  placeholder="https://github.com/username/my-supabase-app"
                  value={repoUrl}
                  onChange={(e) => onRepoUrlChange(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="subtitle" htmlFor="live-url">
                Live Site URL (optional, for Playwright tests)
              </label>
              <div className="input-with-icon">
                <Icon name="globe" size={15} />
                <input
                  id="live-url"
                  className="input-inner"
                  type="text"
                  placeholder="https://my-app.vercel.app"
                  value={liveUrl}
                  onChange={(e) => onLiveUrlChange(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <label
              className={`ownership-box ${
                ownershipConfirmed
                  ? 'confirmed'
                  : repoUrl.trim()
                  ? 'needs-check'
                  : ''
              }`}
            >
              <input
                type="checkbox"
                checked={ownershipConfirmed}
                onChange={(e) => onOwnershipChange(e.target.checked)}
              />
              <span>
                I confirm I own this project and have permission to scan and test it.
              </span>
            </label>

            <button className="btn" type="submit" disabled={scanning || !ownershipConfirmed}>
              {scanning ? 'Cloning & Tracing…' : 'Scan Project →'}
            </button>
          </div>
        </form>
        {scanError && <div className="error-box">{scanError}</div>}
      </section>

      {/* 3. Three Workflow Cards */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700 }}>The CodeNadi Workflow</h3>
        <button
          type="button"
          className="icon-btn"
          style={{ fontSize: '0.82rem', color: 'var(--emerald-bright)' }}
          onClick={() => onNavigate('learn')}
        >
          See How It Works →
        </button>
      </div>

      <section className="workflow-grid">
        <button
          type="button"
          className="workflow-card workflow-card-cyan"
          onClick={() => onNavigate('scans')}
        >
          <div className="workflow-card-top">
            <div className="workflow-icon" style={{ background: 'rgba(56, 189, 248, 0.16)', color: 'var(--cyan)', border: '1px solid rgba(56, 189, 248, 0.35)' }}>
              <Icon name="code" size={17} />
            </div>
            <span className="workflow-arrow">→</span>
          </div>
          <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>1. Trace</div>
          <div style={{ fontWeight: 600, fontSize: '0.86rem', color: '#7dd3fc', marginTop: 2 }}>
            UI → Function → DB
          </div>
          <p className="subtitle" style={{ fontSize: '0.82rem' }}>
            See every button and form traced to exact files and lines.
          </p>
        </button>

        <button
          type="button"
          className="workflow-card workflow-card-purple"
          onClick={() => onNavigate('playground')}
        >
          <div className="workflow-card-top">
            <div className="workflow-icon" style={{ background: 'rgba(168, 85, 247, 0.16)', color: 'var(--violet)', border: '1px solid rgba(168, 85, 247, 0.35)' }}>
              <Icon name="play" size={17} />
            </div>
            <span className="workflow-arrow">→</span>
          </div>
          <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>2. Verify</div>
          <div style={{ fontWeight: 600, fontSize: '0.86rem', color: '#d8b4fe', marginTop: 2 }}>
            Live Browser Pulse
          </div>
          <p className="subtitle" style={{ fontSize: '0.82rem' }}>
            Playwright tests real flows and catches broken buttons.
          </p>
        </button>

        <button
          type="button"
          className="workflow-card workflow-card-emerald"
          onClick={() => onNavigate('quizzes')}
        >
          <div className="workflow-card-top">
            <div className="workflow-icon" style={{ background: 'rgba(34, 197, 94, 0.16)', color: 'var(--emerald-bright)', border: '1px solid rgba(34, 197, 94, 0.35)' }}>
              <Icon name="cap" size={17} />
            </div>
            <span className="workflow-arrow">→</span>
          </div>
          <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>3. Master</div>
          <div style={{ fontWeight: 600, fontSize: '0.86rem', color: '#86efac', marginTop: 2 }}>
            Interactive Viva
          </div>
          <p className="subtitle" style={{ fontSize: '0.82rem' }}>
            Test your own understanding with graph-backed quizzes.
          </p>
        </button>
      </section>

      {/* 4. Recent Scans & Real Activity */}
      <section className="home-bottom-grid">
        <div className="card" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="scans" size={16} />
              <strong style={{ fontSize: '0.98rem' }}>Recent Scans</strong>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ fontSize: '0.82rem', color: 'var(--emerald-bright)' }}
              onClick={() => onNavigate('scans')}
            >
              View All →
            </button>
          </div>

          {uniqueRecentScans.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 16px' }}>
              <Icon name="scans" size={22} />
              <div style={{ fontWeight: 600, color: 'var(--text)', fontSize: '0.92rem' }}>No scans in this workspace yet</div>
              <p className="subtitle" style={{ margin: 0, maxWidth: 320, fontSize: '0.82rem' }}>
                Paste any public GitHub repo above or try a quick demo to see Feature Maps, Live Tests, and Viva quizzes.
              </p>
              <button type="button" className="btn btn-secondary" style={{ marginTop: 8, padding: '7px 14px', fontSize: '0.82rem' }} onClick={onTryDemo}>
                <Icon name="play" size={13} />
                Load Demo Project
              </button>
            </div>
          ) : (
            uniqueRecentScans.map((s) => {
              const name = s.repo_url.split('/').slice(-1)[0].replace(/\.git$/, '') || s.repo_url;
              const shortUrl = s.repo_url.replace(/^https?:\/\//, '').replace(/\.git$/, '');
              const tone =
                s.status === 'completed' || s.status === 'detected'
                  ? 'emerald'
                  : s.status === 'running'
                  ? 'cyan'
                  : 'amber';
              return (
                <button
                  key={s.scan_id}
                  type="button"
                  className="flow-row"
                  style={{ width: '100%', textAlign: 'left', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
                  onClick={() => onOpenScan(s.scan_id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <span className="repo-mini-icon">
                      <Icon name="github" size={15} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text)' }}>{name}</div>
                      <div className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 250 }}>
                        {shortUrl}
                      </div>
                    </div>
                  </div>
                  <StatusPill tone={tone}>{s.status}</StatusPill>
                </button>
              );
            })
          )}
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <strong style={{ fontSize: '0.98rem' }}>Your Activity</strong>
            <StatusPill tone="neutral">Live DB</StatusPill>
          </div>

          <div className="workflow-grid" style={{ marginBottom: 12 }}>
            <div className="flow-row" style={{ marginBottom: 0, padding: 11 }}>
              <div className="pulse-value" style={{ fontSize: '1.5rem' }}>{totalScans}</div>
              <div className="subtitle" style={{ fontSize: '0.78rem' }}>Scans</div>
            </div>
            <div className="flow-row" style={{ marginBottom: 0, padding: 11 }}>
              <div className="pulse-value" style={{ fontSize: '1.5rem', color: 'var(--cyan)' }}>{totalVerified}</div>
              <div className="subtitle" style={{ fontSize: '0.78rem' }}>Verified</div>
            </div>
            <div className="flow-row" style={{ marginBottom: 0, padding: 11 }}>
              <div className="pulse-value" style={{ fontSize: '1.5rem', color: 'var(--emerald-bright)' }}>{totalViva}</div>
              <div className="subtitle" style={{ fontSize: '0.78rem' }}>Viva</div>
            </div>
          </div>

          <div className="flow-row" style={{ marginBottom: 0, padding: 12 }}>
            <div className="subtitle" style={{ fontSize: '0.75rem', marginBottom: 6 }}>
              Features &amp; Verifications Across Scans
            </div>
            {sparkData ? (
              <svg viewBox="0 0 280 56" width="100%" height="56" aria-label="Activity sparkline">
                <defs>
                  <linearGradient id="sparkArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(34, 197, 94, 0.32)" />
                    <stop offset="100%" stopColor="rgba(34, 197, 94, 0)" />
                  </linearGradient>
                </defs>
                <polygon fill="url(#sparkArea)" points={sparkData.areaPoints} />
                <polyline
                  fill="none"
                  stroke="#4ade80"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={sparkData.linePoints}
                />
                <circle cx={sparkData.last.x} cy={sparkData.last.y} r="3.8" fill="#4ade80" />
              </svg>
            ) : (
              <div className="subtitle" style={{ fontSize: '0.8rem' }}>Run a scan to plot real activity.</div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
