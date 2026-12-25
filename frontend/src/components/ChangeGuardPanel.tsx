import { useEffect, useState } from 'react';
import { getChangeGuard } from '../api';
import type { ChangeGuardItem, ChangeGuardResponse } from '../types';
import { StatusPill } from './ui';

interface ChangeGuardPanelProps {
  scanId: number;
}

function statusTone(status: ChangeGuardItem['status']): 'rose' | 'emerald' | 'cyan' | 'amber' | 'neutral' {
  if (status === 'regressed') return 'rose';
  if (status === 'fixed') return 'emerald';
  if (status === 'new') return 'cyan';
  if (status === 'removed') return 'amber';
  return 'neutral';
}

export function ChangeGuardPanel({ scanId }: ChangeGuardPanelProps) {
  const [diff, setDiff] = useState<ChangeGuardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showUnchanged, setShowUnchanged] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getChangeGuard(scanId)
      .then((res) => {
        if (active) setDiff(res);
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Failed to load Change Guard';
        if (msg.toLowerCase().includes('not found')) {
          setDiff({
            has_baseline: false,
            after_scan_id: scanId,
            message: 'No previous scan baseline found on this instance yet. Run a rescan (or connect PostgreSQL DATABASE_URL in production) to compare commit snapshots.',
          });
        } else {
          setError(msg);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scanId]);

  if (loading) {
    return (
      <section className="card">
        <div className="section-tag">Change Guard</div>
        <p className="subtitle">Comparing snapshot against previous scan…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="card">
        <div className="section-tag">Change Guard</div>
        <div className="error-box">{error}</div>
      </section>
    );
  }

  if (!diff || !diff.has_baseline) {
    return (
      <section className="card">
        <div className="section-tag">Change Guard</div>
        <h2 style={{ margin: '4px 0 8px', fontSize: '1.22rem' }}>Snapshot Comparison</h2>
        <p className="subtitle">
          {diff?.message || 'Run a second scan of this repository to compare commits and detect regressions.'}
        </p>
        {diff?.after_commit_sha && (
          <div className="mono" style={{ marginTop: 10 }}>
            Current snapshot commit: <code>{diff.after_commit_sha.slice(0, 12)}</code>
          </div>
        )}
      </section>
    );
  }

  const summary = diff.summary || { regressed: 0, fixed: 0, new: 0, removed: 0, unchanged: 0 };
  const items = diff.items || [];
  const changedItems = showUnchanged ? items : items.filter((i) => i.status !== 'unchanged');

  return (
    <section className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className="section-tag">Change Guard · Snapshot Diff</div>
          <h2 style={{ margin: '4px 0 4px', fontSize: '1.25rem' }}>What Changed</h2>
          <p className="subtitle">
            Comparing Scan #{diff.before_scan_id}{' '}
            {diff.before_commit_sha ? `(${diff.before_commit_sha.slice(0, 8)})` : ''} → Scan #{diff.after_scan_id}{' '}
            {diff.after_commit_sha ? `(${diff.after_commit_sha.slice(0, 8)})` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <StatusPill tone="rose">{summary.regressed} regressed</StatusPill>
          <StatusPill tone="emerald">{summary.fixed} fixed</StatusPill>
          <StatusPill tone="cyan">{summary.new} new</StatusPill>
          <StatusPill tone="amber">{summary.removed} removed</StatusPill>
          <StatusPill tone="neutral">{summary.unchanged} unchanged</StatusPill>
        </div>
      </div>

      {diff.changed_files && diff.changed_files.length > 0 && (
        <div className="flow-row" style={{ marginTop: 14, padding: '12px 14px' }}>
          <div className="pulse-label" style={{ marginBottom: 6 }}>
            Changed Files ({diff.changed_files.length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {diff.changed_files.map((fp) => (
              <span key={fp} className="pill" style={{ fontSize: '0.76rem' }}>
                {fp}
              </span>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0 10px' }}>
        <strong style={{ fontSize: '0.95rem' }}>
          {changedItems.length === 0 ? 'No feature status changes detected' : `What Changed (${changedItems.length})`}
        </strong>
        <button
          type="button"
          className="filter-pill"
          onClick={() => setShowUnchanged((v) => !v)}
        >
          {showUnchanged ? 'Hide unchanged' : `Show unchanged (${summary.unchanged})`}
        </button>
      </div>

      <div style={{ display: 'grid', gap: 10 }}>
        {changedItems.map((item) => (
          <div key={item.feature_id} className="flow-row" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <strong>{item.ui_label}</strong>{' '}
                <span className="mono" style={{ fontSize: '0.78rem' }}>
                  {item.file_path}:{item.line_number}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <StatusPill tone={statusTone(item.status)}>{item.status}</StatusPill>
                <StatusPill tone="neutral">{item.evidence_label}</StatusPill>
              </div>
            </div>

            <div className="subtitle" style={{ marginTop: 6, fontSize: '0.85rem' }}>
              {item.likely_causes.length > 0 ? (
                <>
                  Likely cause ({item.cause_label}):{' '}
                  <code>{item.likely_causes.join(', ')}</code>
                </>
              ) : (
                <span>Cause: <strong>cause unknown</strong> (no changed file intersects this feature&apos;s graph path)</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
