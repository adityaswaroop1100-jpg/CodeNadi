import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { ScanResponse } from '../types';
import { HeroIllustration } from './HeroIllustration';
import {
  AnimatedCounter,
  DripDivider,
  MagneticButton,
  Reveal,
  RevealGroup,
  RevealItem,
  TiltCard,
  WordReveal,
} from './motion';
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
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!scanning) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec((Date.now() - started) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [scanning]);

  const scanStages = [
    'Fetching repository archive',
    'Detecting stack & frameworks',
    'Parsing AST & tracing call graph',
    'Building Summary, Pitch & Viva',
  ];
  const activeStageIdx = Math.min(scanStages.length - 1, Math.floor(elapsedSec / 1.8));

  const focusScanner = () => {
    repoInputRef.current?.focus();
    repoInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Parse owner/repo cleanly from pasted GitHub URLs
  const parsedRepo = (() => {
    const raw = repoUrl.trim();
    if (!raw) return { valid: false, slug: null as string | null, normalized: '' };
    const cleaned = raw.replace(/^git\+/, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    const m = cleaned.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/.*)?$/i);
    if (!m) return { valid: false, slug: null, normalized: '' };
    return { valid: true, slug: `${m[1]}/${m[2]}`, normalized: `https://github.com/${m[1]}/${m[2]}` };
  })();

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        onRepoUrlChange(text.trim());
        repoInputRef.current?.focus();
      }
    } catch {
      repoInputRef.current?.focus();
    }
  };

  const handleScannerSubmit = (e: React.FormEvent) => {
    if (parsedRepo.valid && parsedRepo.normalized !== repoUrl.trim()) {
      onRepoUrlChange(parsedRepo.normalized);
    }
    onStartScan(e);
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
      {/* 1. Midnight Symbiote Editorial Hero (12-col grid, oversized headline, 1 clear CTA, sculpted centerpiece) */}
      <Reveal immediate className="ms-hero-grid">
        <div className="ms-hero-copy">
          <div className="ms-eyebrow">
            <span className="ms-eyebrow-dot" />
            <span>Static AST · Live Verification · Viva</span>
          </div>

          <WordReveal
            as="h1"
            text="Understand every"
            accentText="living line."
            className="ms-hero-headline"
            accentClassName="ms-headline-accent"
          />

          <p className="ms-hero-lead">
            Paste any GitHub repository to trace UI actions to exact files and database tables, verify live browser flows, and master your project defense.
          </p>

          <div className="ms-hero-cta-row">
            <MagneticButton className="ms-btn-acid" onClick={focusScanner}>
              Scan a Repository →
            </MagneticButton>
            <button type="button" className="ms-link-subtle" onClick={onTryDemo}>
              Try live demo
            </button>
          </div>
        </div>

        <div className="ms-hero-visual">
          <HeroIllustration
            repoSlug={parsedRepo.slug}
            scanning={scanning}
            stageLabel={scanStages[activeStageIdx]}
            elapsedSec={elapsedSec}
            latestScan={recentScans[0] ?? null}
          />
        </div>
      </Reveal>

      <DripDivider tone="violet" />

      {/* 2. Repository Scanner — Primary Action, Above the Fold */}
      <Reveal immediate delay={0.08} className="card scanner-card">
        <div className="scanner-watermark" aria-hidden="true">
          <Icon name="github" size={110} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14, position: 'relative', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="brand-mark" style={{ background: 'rgba(163, 255, 18, 0.14)', borderColor: 'rgba(163, 255, 18, 0.45)', color: '#a3ff12' }}>
              <Icon name="github" size={18} />
            </div>
            <div>
              <div className="section-tag" style={{ color: '#a3ff12' }}>Step 1 · Paste Repository Link</div>
              <h3 style={{ margin: '2px 0 0', fontSize: '1.18rem' }}>Scan a Repository</h3>
            </div>
          </div>
          <div className="scanner-trust-pills">
            <span className="trust-pill">
              <Icon name="shield" size={12} />
              Static Parsing Only
            </span>
            <span className="trust-pill">
              <Icon name="spark" size={12} />
              Zero Code Execution
            </span>
            <span className="trust-pill">
              <Icon name="lock" size={12} />
              Your Data Stays Private
            </span>
          </div>
        </div>

        <div className="scanner-steps-bar" aria-label="Scan progress steps">
          <span className={`scanner-step-chip ${parsedRepo.valid ? 'done' : repoUrl.trim() ? 'warn' : ''}`}>
            {parsedRepo.valid ? '✓' : '1'} {parsedRepo.valid ? parsedRepo.slug : 'Paste GitHub URL'}
          </span>
          <span>→</span>
          <span className={`scanner-step-chip ${ownershipConfirmed ? 'done' : ''}`}>
            {ownershipConfirmed ? '✓' : '2'} Confirm ownership
          </span>
          <span>→</span>
          <span className={`scanner-step-chip ${scanning ? 'active' : ''}`}>
            {scanning ? '●' : '3'} Inspect Feature Map &amp; Viva
          </span>
        </div>

        <form onSubmit={handleScannerSubmit} className="form-grid" style={{ position: 'relative' }}>
          <div className="scanner-inputs-row">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <label className="subtitle" htmlFor="repo-url" style={{ color: 'var(--text)', fontWeight: 600 }}>
                  Public GitHub Repository URL *
                </label>
                {parsedRepo.valid ? (
                  <span className="repo-status-pill is-valid" role="status">
                    ✓ Valid GitHub repo
                  </span>
                ) : repoUrl.trim() ? (
                  <span className="repo-status-pill is-warn" role="status">
                    Use github.com/owner/repo
                  </span>
                ) : null}
              </div>
              <div
                className={`input-with-icon scanner-url-box ${
                  parsedRepo.valid ? 'is-valid' : repoUrl.trim() ? 'is-warn' : ''
                }`}
              >
                <Icon name="code" size={15} />
                <input
                  ref={repoInputRef}
                  id="repo-url"
                  className="input-inner"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(repoUrl.trim() && !parsedRepo.valid)}
                  placeholder="https://github.com/username/my-supabase-app"
                  value={repoUrl}
                  onChange={(e) => onRepoUrlChange(e.target.value)}
                  required
                />
                {repoUrl.trim() ? (
                  <button
                    type="button"
                    className="input-action-btn"
                    aria-label="Clear repository URL"
                    onClick={() => {
                      onRepoUrlChange('');
                      repoInputRef.current?.focus();
                    }}
                  >
                    ×
                  </button>
                ) : (
                  <button
                    type="button"
                    className="input-action-btn"
                    aria-label="Paste GitHub URL from clipboard"
                    onClick={handlePasteClipboard}
                  >
                    Paste
                  </button>
                )}
              </div>
              <div className="scanner-quick-row">
                <span className="scanner-quick-label">Quick try:</span>
                <button
                  type="button"
                  className="scanner-quick-chip"
                  onClick={() => onRepoUrlChange('https://github.com/adityaswaroop1100-jpg/CodeNadi')}
                >
                  CodeNadi
                </button>
                <button
                  type="button"
                  className="scanner-quick-chip"
                  onClick={() => onRepoUrlChange('https://github.com/adityaswaroop1100-jpg/campus-clash')}
                >
                  campus-clash
                </button>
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
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://my-app.vercel.app"
                  value={liveUrl}
                  onChange={(e) => onLiveUrlChange(e.target.value)}
                />
                {liveUrl.trim() && (
                  <button
                    type="button"
                    className="input-action-btn"
                    aria-label="Clear live site URL"
                    onClick={() => onLiveUrlChange('')}
                  >
                    ×
                  </button>
                )}
              </div>
              <div className="scanner-quick-row">
                <span className="scanner-quick-label">
                  Optional — leave blank for static-only code trace &amp; Viva.
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <label
              className={`ownership-box ${
                ownershipConfirmed
                  ? 'confirmed'
                  : parsedRepo.valid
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

            <MagneticButton className="btn btn-pill" type="submit" disabled={scanning || !ownershipConfirmed || !parsedRepo.valid}>
              {scanning ? `Scanning… ${elapsedSec.toFixed(1)}s` : 'Scan Project →'}
            </MagneticButton>
          </div>

          <AnimatePresence>
            {scanning && (
              <motion.div
                className="scan-progress-panel"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24 }}
              >
                <div className="scan-progress-head">
                  <span className="scan-live-label">
                    <span className="scan-live-dot" />
                    {scanStages[activeStageIdx]}…
                  </span>
                  <span className="mono" style={{ color: '#a3ff12' }}>
                    {elapsedSec.toFixed(1)}s
                  </span>
                </div>
                <div className="scan-progress-bar">
                  <motion.div
                    className="scan-progress-fill"
                    initial={{ scaleX: 0.12 }}
                    animate={{ scaleX: Math.min(0.94, 0.2 + activeStageIdx * 0.24 + (elapsedSec % 1.8) * 0.08) }}
                    style={{ transformOrigin: 'left center', width: '100%' }}
                    transition={{ duration: 0.35, ease: 'easeOut' }}
                  />
                </div>
                <div className="scan-stage-pills">
                  {scanStages.map((stage, i) => (
                    <span
                      key={stage}
                      className={`scan-stage-pill ${i < activeStageIdx ? 'done' : i === activeStageIdx ? 'active' : ''}`}
                    >
                      {i < activeStageIdx ? '✓' : i === activeStageIdx ? '●' : '○'} {stage}
                    </span>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </form>

        <AnimatePresence>
          {scanError && (
            <motion.div
              className="error-box"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
            >
              {scanError}
            </motion.div>
          )}
        </AnimatePresence>
      </Reveal>

      <DripDivider tone="acid" />

      {/* 3. Three Workflow Cards */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: '#a3ff12', display: 'inline-flex' }}>
            <Icon name="scans" size={17} />
          </span>
          <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700 }}>
            The <span style={{ color: '#a3ff12' }}>CodeNadi</span> Workflow
          </h3>
        </div>
        <button
          type="button"
          className="icon-btn"
          style={{ fontSize: '0.82rem', color: '#a3ff12' }}
          onClick={() => onNavigate('learn')}
        >
          See How It Works →
        </button>
      </div>

      <RevealGroup className="workflow-grid" stagger={0.07}>
        <RevealItem>
          <TiltCard
            as="button"
            glowTone="violet"
            className="workflow-card workflow-card-cyan workflow-card-illustrated"
            onClick={() => onNavigate('scans')}
          >
            <div className="workflow-card-body">
              <div className="workflow-card-head-inline">
                <div className="workflow-icon" style={{ background: 'rgba(139, 92, 246, 0.2)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.48)', marginBottom: 0 }}>
                  <Icon name="code" size={17} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>1. Trace</div>
                  <div style={{ fontWeight: 600, fontSize: '0.82rem', color: '#c4b5fd' }}>
                    UI → Function → DB
                  </div>
                </div>
              </div>
              <p className="subtitle" style={{ fontSize: '0.8rem', marginTop: 10 }}>
                See every button and form traced to exact files and lines.
              </p>
            </div>
            <svg className="workflow-mini-art" viewBox="0 0 110 86" aria-hidden="true">
              <rect x="10" y="10" width="92" height="66" rx="10" fill="rgba(8, 8, 14, 0.92)" stroke="rgba(139, 92, 246, 0.65)" strokeWidth="1.4" />
              <circle cx="22" cy="21" r="2.6" fill="#ff4d7d" />
              <circle cx="31" cy="21" r="2.6" fill="#f59e0b" />
              <circle cx="40" cy="21" r="2.6" fill="#a3ff12" />
              <rect x="20" y="33" width="36" height="4" rx="2" fill="#8b5cf6" opacity="0.95" />
              <rect x="26" y="43" width="54" height="4" rx="2" fill="#a3ff12" opacity="0.9" />
              <rect x="26" y="53" width="42" height="4" rx="2" fill="#c4b5fd" opacity="0.85" />
              <rect x="20" y="63" width="30" height="4" rx="2" fill="#94a3b8" opacity="0.6" />
            </svg>
          </TiltCard>
        </RevealItem>

        <RevealItem>
          <TiltCard
            as="button"
            glowTone="dual"
            className="workflow-card workflow-card-purple workflow-card-illustrated"
            onClick={() => onNavigate('playground')}
          >
            <div className="workflow-card-body">
              <div className="workflow-card-head-inline">
                <div className="workflow-icon" style={{ background: 'rgba(139, 92, 246, 0.22)', color: '#a78bfa', border: '1px solid rgba(163, 255, 18, 0.38)', marginBottom: 0 }}>
                  <Icon name="play" size={17} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>2. Verify</div>
                  <div style={{ fontWeight: 600, fontSize: '0.82rem', color: '#d8b4fe' }}>
                    Live Browser Pulse
                  </div>
                </div>
              </div>
              <p className="subtitle" style={{ fontSize: '0.8rem', marginTop: 10 }}>
                Playwright tests real flows and catches broken buttons.
              </p>
            </div>
            <svg className="workflow-mini-art" viewBox="0 0 110 86" aria-hidden="true">
              <rect x="10" y="10" width="92" height="66" rx="10" fill="rgba(10, 8, 18, 0.92)" stroke="rgba(139, 92, 246, 0.65)" strokeWidth="1.4" />
              <line x1="10" y1="26" x2="102" y2="26" stroke="rgba(139, 92, 246, 0.35)" strokeWidth="1" />
              <circle cx="22" cy="18" r="2.4" fill="#c4b5fd" />
              <circle cx="30" cy="18" r="2.4" fill="#8b5cf6" />
              <circle cx="38" cy="18" r="2.4" fill="#a3ff12" />
              <rect x="20" y="36" width="38" height="28" rx="6" fill="rgba(139, 92, 246, 0.16)" stroke="rgba(196, 161, 255, 0.35)" />
              <circle cx="78" cy="50" r="13" fill="rgba(163, 255, 18, 0.16)" stroke="#a3ff12" strokeWidth="1.6" />
              <path d="M 72 50 L 76 54 L 84 46" fill="none" stroke="#a3ff12" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </TiltCard>
        </RevealItem>

        <RevealItem>
          <TiltCard
            as="button"
            glowTone="acid"
            className="workflow-card workflow-card-emerald workflow-card-illustrated"
            onClick={() => onNavigate('quizzes')}
          >
            <div className="workflow-card-body">
              <div className="workflow-card-head-inline">
                <div className="workflow-icon" style={{ background: 'rgba(163, 255, 18, 0.14)', color: '#a3ff12', border: '1px solid rgba(163, 255, 18, 0.45)', marginBottom: 0 }}>
                  <Icon name="cap" size={17} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>3. Master</div>
                  <div style={{ fontWeight: 600, fontSize: '0.82rem', color: '#c5ff5c' }}>
                    Interactive Viva
                  </div>
                </div>
              </div>
              <p className="subtitle" style={{ fontSize: '0.8rem', marginTop: 10 }}>
                Test your own understanding with graph-backed quizzes.
              </p>
            </div>
            <svg className="workflow-mini-art" viewBox="0 0 110 86" aria-hidden="true">
              <rect x="14" y="8" width="84" height="70" rx="10" fill="rgba(8, 12, 8, 0.92)" stroke="rgba(163, 255, 18, 0.58)" strokeWidth="1.4" />
              <rect x="24" y="20" width="12" height="12" rx="3" fill="rgba(163, 255, 18, 0.18)" stroke="#a3ff12" strokeWidth="1.3" />
              <path d="M 27 26 L 29.5 28.5 L 34 23.5" fill="none" stroke="#a3ff12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="42" y="24" width="44" height="4" rx="2" fill="#c5ff5c" opacity="0.85" />
              <rect x="24" y="38" width="12" height="12" rx="3" fill="rgba(163, 255, 18, 0.18)" stroke="#a3ff12" strokeWidth="1.3" />
              <path d="M 27 44 L 29.5 46.5 L 34 41.5" fill="none" stroke="#a3ff12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="42" y="42" width="36" height="4" rx="2" fill="#a78bfa" opacity="0.85" />
              <rect x="24" y="56" width="12" height="12" rx="3" fill="rgba(163, 255, 18, 0.18)" stroke="#a3ff12" strokeWidth="1.3" />
              <path d="M 27 62 L 29.5 64.5 L 34 59.5" fill="none" stroke="#a3ff12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="42" y="60" width="40" height="4" rx="2" fill="#c5ff5c" opacity="0.7" />
            </svg>
          </TiltCard>
        </RevealItem>
      </RevealGroup>

      {/* 4. Recent Scans & Real Activity */}
      <Reveal className="home-bottom-grid" delay={0.05}>
        <div className="card home-bottom-card" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="section-icon-dot section-icon-dot-emerald">
                <Icon name="scans" size={14} />
              </span>
              <strong style={{ fontSize: '1rem', letterSpacing: '-0.01em' }}>Recent Scans</strong>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ fontSize: '0.82rem', color: '#a3ff12' }}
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
              <MagneticButton className="btn btn-secondary" style={{ marginTop: 8, padding: '7px 14px', fontSize: '0.82rem' }} onClick={onTryDemo}>
                <Icon name="play" size={13} />
                Load Demo Project
              </MagneticButton>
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

        <div className="card home-bottom-card" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="section-icon-dot section-icon-dot-cyan">
                <Icon name="spark" size={14} />
              </span>
              <strong style={{ fontSize: '1rem', letterSpacing: '-0.01em' }}>Your Activity</strong>
            </div>
            <StatusPill tone="emerald">Live DB</StatusPill>
          </div>

          <div className="workflow-grid" style={{ marginBottom: 12 }}>
            <div className="activity-stat-tile activity-stat-neutral">
              <div className="pulse-value" style={{ fontSize: '1.55rem' }}>
                <AnimatedCounter value={totalScans} />
              </div>
              <div className="subtitle" style={{ fontSize: '0.76rem', marginTop: 2 }}>Scans</div>
            </div>
            <div className="activity-stat-tile activity-stat-cyan">
              <div className="pulse-value" style={{ fontSize: '1.55rem', color: '#a78bfa' }}>
                <AnimatedCounter value={totalVerified} />
              </div>
              <div className="subtitle" style={{ fontSize: '0.76rem', marginTop: 2 }}>Verified</div>
            </div>
            <div className="activity-stat-tile activity-stat-emerald">
              <div className="pulse-value" style={{ fontSize: '1.55rem', color: '#a3ff12' }}>
                <AnimatedCounter value={totalViva} />
              </div>
              <div className="subtitle" style={{ fontSize: '0.76rem', marginTop: 2 }}>Viva</div>
            </div>
          </div>

          <div className="activity-spark-box">
            <div className="subtitle" style={{ fontSize: '0.75rem', marginBottom: 6 }}>
              Features &amp; Verifications Across Scans
            </div>
            {sparkData ? (
              <svg viewBox="0 0 280 56" width="100%" height="56" aria-label="Activity sparkline">
                <defs>
                  <linearGradient id="sparkArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(163, 255, 18, 0.34)" />
                    <stop offset="100%" stopColor="rgba(139, 92, 246, 0)" />
                  </linearGradient>
                </defs>
                <polygon fill="url(#sparkArea)" points={sparkData.areaPoints} />
                <polyline
                  fill="none"
                  stroke="#a3ff12"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={sparkData.linePoints}
                />
                <circle cx={sparkData.last.x} cy={sparkData.last.y} r="3.8" fill="#a3ff12" />
              </svg>
            ) : (
              <div className="subtitle" style={{ fontSize: '0.8rem' }}>Run a scan to plot real activity.</div>
            )}
          </div>
        </div>
      </Reveal>
    </div>
  );
}
