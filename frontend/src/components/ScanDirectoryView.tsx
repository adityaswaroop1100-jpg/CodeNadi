import { LayoutGroup, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { SPRING_SNAPPY } from '../motion/config';
import type { ScanResponse } from '../types';
import { IsometricBadge3D } from './Spatial3D';
import { DripDivider, MagneticButton, Reveal, TiltCard, WordReveal } from './motion';
import { Icon, StatusPill } from './ui';

interface ScanDirectoryViewProps {
  scans: ScanResponse[];
  onSelectScan: (scanId: number) => void;
  onNewScan: () => void;
}

export function ScanDirectoryView({ scans, onSelectScan, onNewScan }: ScanDirectoryViewProps) {
  const [showAllRuns, setShowAllRuns] = useState(false);
  const [query, setQuery] = useState('');

  // Group by repo_url so the default view shows one clean row per project.
  const latestPerRepo = useMemo(() => {
    const seen = new Set<string>();
    const out: ScanResponse[] = [];
    for (const s of scans) {
      const key = s.repo_url.replace(/\.git$/, '').toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(s);
      }
    }
    return out;
  }, [scans]);

  const visibleScans = useMemo(() => {
    const base = showAllRuns ? scans : latestPerRepo;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (s) =>
        s.repo_url.toLowerCase().includes(q) ||
        s.frameworks.some((fw) => fw.toLowerCase().includes(q)) ||
        String(s.scan_id) === q,
    );
  }, [scans, latestPerRepo, showAllRuns, query]);

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Reveal immediate className="page-hero page-hero-emerald">
        <div className="page-hero-top">
          <div>
            <div className="section-tag">Scans Directory</div>
            <WordReveal as="h2" text="Scanned" accentText="Repositories" className="page-hero-title" />
            <p className="subtitle" style={{ maxWidth: 600 }}>
              Open any project below to inspect its summary, traced feature map, live browser checks, and security findings.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <IsometricBadge3D variant="scans" />
            <MagneticButton className="btn btn-pill" onClick={onNewScan}>
              <Icon name="plus" size={16} />
              New Scan
            </MagneticButton>
          </div>
        </div>
      </Reveal>

      <DripDivider tone="violet" />

      <Reveal className="card" style={{ marginBottom: 0 }}>
        <div className="dir-toolbar">
          <input
            type="text"
            className="input dir-search"
            placeholder="Filter by repository or stack..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="filter-pills">
            <button
              type="button"
              className={`filter-pill ${!showAllRuns ? 'active' : ''}`}
              onClick={() => setShowAllRuns(false)}
            >
              Latest per Project ({latestPerRepo.length})
            </button>
            <button
              type="button"
              className={`filter-pill ${showAllRuns ? 'active' : ''}`}
              onClick={() => setShowAllRuns(true)}
            >
              All Runs ({scans.length})
            </button>
          </div>
        </div>

        {visibleScans.length === 0 ? (
          <div className="empty-state">
            <Icon name="scans" size={28} />
            <h3>{scans.length === 0 ? 'No scans yet' : 'No matching repositories'}</h3>
            <p className="subtitle">
              {scans.length === 0
                ? 'Scan a public React or Next.js repository from Home to get started.'
                : 'Try clearing your filter.'}
            </p>
          </div>
        ) : (
          <LayoutGroup id="scan-gallery">
            <div style={{ display: 'grid', gap: 10 }}>
              {visibleScans.map((s) => {
                const repoName = s.repo_url.split('/').slice(-1)[0].replace(/\.git$/, '');
                const repoOwner = s.repo_url.split('/').slice(-2, -1)[0] || '';
                const statusTone =
                  s.status === 'completed' ? 'emerald' : s.status === 'failed' ? 'rose' : 'amber';
                return (
                  <motion.div key={s.scan_id} layout transition={SPRING_SNAPPY}>
                    <TiltCard
                      as="button"
                      maxTilt={3}
                      glowTone="dual"
                      layoutId={`scan-card-${s.scan_id}`}
                      className="scan-list-row"
                      style={{ width: '100%' }}
                      onClick={() => onSelectScan(s.scan_id)}
                    >
                      <div className="scan-dir-repo">
                        <span className="scan-dir-icon">
                          <Icon name="github" size={17} />
                        </span>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '0.98rem' }}>{repoName}</strong>
                            <span className="mono" style={{ fontSize: '0.78rem' }}>
                              {repoOwner} · #{s.scan_id}
                            </span>
                          </div>
                          <div className="subtitle" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                            {s.frameworks.length > 0 ? s.frameworks.join(' · ') : 'Web'}
                          </div>
                        </div>
                      </div>

                      <div className="scan-list-right">
                        <div className="scan-dir-metrics">
                          <span>
                            <strong style={{ color: '#c4b5fd' }}>{s.pulse_traced}</strong> traced
                          </span>
                          <span>
                            <strong style={{ color: '#a3ff12' }}>{s.pulse_verified}</strong> verified
                          </span>
                        </div>
                        <StatusPill tone={statusTone}>{s.status}</StatusPill>
                        <span className="subtitle" style={{ fontSize: '0.84rem', color: '#a3ff12', fontWeight: 600 }}>
                          Inspect →
                        </span>
                      </div>
                    </TiltCard>
                  </motion.div>
                );
              })}
            </div>
          </LayoutGroup>
        )}
      </Reveal>
    </div>
  );
}
