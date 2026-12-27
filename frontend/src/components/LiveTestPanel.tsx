import { useEffect, useState } from 'react';
import type { TestRunItem, TracedFeature } from '../types';

interface LiveTestPanelProps {
  scanId: number;
  initialLiveUrl: string | null;
  features: TracedFeature[];
  testRuns: TestRunItem[];
  isRunning: boolean;
  error: string | null;
  onRunTests: (payload: {
    live_url: string;
    selected_feature_ids: string[];
    test_email?: string;
    test_password?: string;
  }) => Promise<void>;
}

function isLikelyDestructive(f: TracedFeature): boolean {
  const txt = `${f.ui_label} ${f.description}`.toLowerCase();
  const hasDel = f.tables_touched.some((t) => t.operation === 'delete') ||
    f.api_routes.some((a) => a.method === 'DELETE');
  return hasDel || /\b(delete|remove|destroy|pay|checkout|stripe|billing)\b/.test(txt);
}

function resultBadgeClass(result: string): string {
  if (result === 'Verified (tested)') return 'badge badge-verified';
  if (result === 'broken') return 'badge badge-broken';
  if (result === 'not tested by design') return 'badge badge-skip';
  return 'badge badge-guess';
}

export function LiveTestPanel({
  scanId,
  initialLiveUrl,
  features = [],
  testRuns = [],
  isRunning,
  error,
  onRunTests,
}: LiveTestPanelProps) {
  const safeFeatures = Array.isArray(features) ? features : [];
  const safeTestRuns = Array.isArray(testRuns) ? testRuns : [];
  const [liveUrl, setLiveUrl] = useState(initialLiveUrl || '');
  const [testEmail, setTestEmail] = useState('');
  const [testPassword, setTestPassword] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    setLiveUrl(initialLiveUrl || '');
  }, [initialLiveUrl]);

  // Default to login + all non-destructive traced flows
  useEffect(() => {
    const defaults = safeFeatures
      .filter((f) => !isLikelyDestructive(f))
      .map((f) => f.feature_id);
    setSelectedIds(defaults);
  }, [features]);

  const toggleFeature = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onRunTests({
      live_url: liveUrl.trim(),
      selected_feature_ids: selectedIds,
      test_email: testEmail.trim() || undefined,
      test_password: testPassword || undefined,
    });
    // Clear password from component state immediately after submitting
    setTestPassword('');
  };

  return (
    <section id="section-tests" className="card">
      <div className="section-tag">Section 5 · Live Browser Verification</div>
      <h2 style={{ margin: '4px 0 6px', fontSize: '1.25rem' }}>Live Pulse Tests (Playwright)</h2>
      <p className="subtitle" style={{ marginBottom: 14 }}>
        Tests selected flows on your live URL. Delete and payment actions are always skipped as{' '}
        <strong>not tested by design</strong>. Test passwords are never stored.
      </p>

      <form onSubmit={handleSubmit} className="form-grid" style={{ marginBottom: 16 }}>
        <div>
          <label className="subtitle" htmlFor="live-url-test">
            Live Site URL
          </label>
          <input
            id="live-url-test"
            className="input"
            type="text"
            placeholder="https://your-app.vercel.app"
            value={liveUrl}
            onChange={(e) => setLiveUrl(e.target.value)}
            required
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label className="subtitle" htmlFor="test-email">
              Test Account Email (optional)
            </label>
            <input
              id="test-email"
              className="input"
              type="email"
              placeholder="student@example.com"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="subtitle" htmlFor="test-password">
              Test Account Password (optional, never saved)
            </label>
            <input
              id="test-password"
              className="input"
              type="password"
              placeholder="••••••••"
              value={testPassword}
              onChange={(e) => setTestPassword(e.target.value)}
            />
          </div>
        </div>

        {safeFeatures.length > 0 && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'rgba(9, 14, 23, 0.55)',
            }}
          >
            <div className="subtitle" style={{ marginBottom: 10 }}>
              Flows to test (<strong>{selectedIds.length}</strong> non-destructive flows selected):
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {safeFeatures
                .filter((f) => f.ui_label && f.ui_label.trim().length > 2)
                .slice(0, 12)
                .map((f) => {
                  const destructive = isLikelyDestructive(f);
                  return (
                    <label
                      key={f.feature_id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.83rem',
                        padding: '5px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(f.feature_id)}
                        onChange={() => toggleFeature(f.feature_id)}
                      />
                      <span>{f.ui_label}</span>
                      {destructive && <span className="badge badge-skip">not tested by design</span>}
                    </label>
                  );
                })}
            </div>
            {safeFeatures.length > 12 && (
              <div className="subtitle" style={{ marginTop: 8, fontSize: '0.8rem' }}>
                Showing top 12 of {safeFeatures.length} traced flows (all {selectedIds.length} selected non-destructive flows run automatically).
              </div>
            )}
          </div>
        )}

        <div>
          <button className="btn" type="submit" disabled={isRunning || !liveUrl.trim()}>
            {isRunning ? 'Running Playwright Tests…' : 'Run Live Tests'}
          </button>
        </div>
      </form>

      {error && <div className="error-box">{error}</div>}

      {safeTestRuns.length > 0 && (
        <div>
          <h3 style={{ margin: '12px 0 8px', fontSize: '1rem' }}>Test Results</h3>
          {safeTestRuns.map((tr, idx) => {
            const shotName = tr.screenshot_path ? tr.screenshot_path.split('/').pop() : null;
            return (
              <div key={idx} className="flow-row">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{tr.flow_name}</strong>
                  <span className={resultBadgeClass(tr.result)}>{tr.result}</span>
                </div>
                {tr.error_message && (
                  <div className="subtitle" style={{ marginTop: 4 }}>
                    {tr.error_message}
                  </div>
                )}
                {shotName && (
                  <div style={{ marginTop: 8 }}>
                    <a
                      href={`/api/scans/${scanId}/screenshots/${shotName}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: 'var(--info)', fontSize: '0.84rem' }}
                    >
                      Open full screenshot ({shotName})
                    </a>
                    <img
                      src={`/api/scans/${scanId}/screenshots/${shotName}`}
                      alt={`Screenshot for ${tr.flow_name}`}
                      className="screenshot-thumb"
                      loading="lazy"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
