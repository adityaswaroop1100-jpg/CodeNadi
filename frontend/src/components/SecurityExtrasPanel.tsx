import { useState } from 'react';
import type { FindingItem, RescanComparison } from '../types';

interface SecurityExtrasPanelProps {
  scanId: number;
  findings: FindingItem[];
  comparison: RescanComparison | null;
  rescanning: boolean;
  onRescan: () => Promise<void>;
}

export function SecurityExtrasPanel({
  scanId,
  findings,
  comparison,
  rescanning,
  onRescan,
}: SecurityExtrasPanelProps) {
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const copyPrompt = async (f: FindingItem) => {
    try {
      await navigator.clipboard.writeText(f.fix_prompt);
      setCopiedId(f.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // clipboard unavailable in non-https/test env
    }
  };

  return (
    <section id="section-security" className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div className="section-tag">Section 7 · Supporting Checks</div>
          <h2 style={{ margin: '4px 0 0', fontSize: '1.25rem' }}>
            Security Extras &amp; Fix Prompts (Scan #{scanId})
          </h2>
          <p className="subtitle">
            Listed separately from your Pulse numbers — a clean scan does not prove an app is secure.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onRescan} disabled={rescanning}>
          {rescanning ? 'Rescanning…' : 'Rescan & Compare'}
        </button>
      </div>

      {comparison && (
        <div className="flow-row" style={{ marginTop: 14, borderColor: 'var(--info)' }}>
          <strong>
            Rescan Comparison (#{comparison.before_scan_id} → #{comparison.after_scan_id})
          </strong>
          <div className="flow-chain">
            <span className="chain-chip">
              Verified: {comparison.pulse_diff.pulse_verified.before} → {comparison.pulse_diff.pulse_verified.after}{' '}
              ({comparison.pulse_diff.pulse_verified.delta >= 0 ? `+${comparison.pulse_diff.pulse_verified.delta}` : comparison.pulse_diff.pulse_verified.delta})
            </span>
            <span className="chain-chip">
              Traced: {comparison.pulse_diff.pulse_traced.before} → {comparison.pulse_diff.pulse_traced.after}{' '}
              ({comparison.pulse_diff.pulse_traced.delta >= 0 ? `+${comparison.pulse_diff.pulse_traced.delta}` : comparison.pulse_diff.pulse_traced.delta})
            </span>
            <span className="chain-chip">
              Resolved findings: <strong>{comparison.resolved_findings.length}</strong>
            </span>
            <span className="chain-chip">
              New findings: <strong>{comparison.new_findings.length}</strong>
            </span>
          </div>
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        {findings.length === 0 ? (
          <p className="subtitle">No exposed secrets, missing RLS tables, or broken-flow findings recorded.</p>
        ) : (
          findings.map((f) => (
            <div key={f.id} className="flow-row">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                <div>
                  <strong>{f.finding_type}</strong>{' '}
                  {f.file_path && (
                    <span className="mono">
                      ({f.file_path}:{f.line_number ?? 1})
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <span className={f.severity === 'high' ? 'badge badge-broken' : 'badge badge-guess'}>
                    {f.severity}
                  </span>
                  <span className="badge badge-code">{f.evidence_label}</span>
                </div>
              </div>

              <p style={{ margin: '6px 0', fontSize: '0.9rem' }}>{f.description}</p>

              <div
                className="mono"
                style={{
                  background: 'var(--bg)',
                  padding: 8,
                  borderRadius: 6,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <span style={{ whiteSpace: 'pre-wrap' }}>{f.fix_prompt}</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ flexShrink: 0, padding: '4px 10px', fontSize: '0.78rem' }}
                  onClick={() => copyPrompt(f)}
                >
                  {copiedId === f.id ? 'Copied!' : 'Copy Fix Prompt'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
