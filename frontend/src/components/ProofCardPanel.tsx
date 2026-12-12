import { useEffect, useState } from 'react';
import {
  createScanProofCard,
  deleteScanProofCard,
  getScanProofCard,
  getVerificationToken,
  updateScanProofCard,
  verifyLiveSite,
} from '../api';
import type { ProofCardResponse } from '../types';
import { StatusPill } from './ui';

interface ProofCardPanelProps {
  scanId: number;
}

export function ProofCardPanel({ scanId }: ProofCardPanelProps) {
  const [proof, setProof] = useState<ProofCardResponse | null>(null);
  const [verifyInfo, setVerifyInfo] = useState<{
    live_url: string | null;
    verification_status: string;
    file_path: string;
    expected_content: string;
  } | null>(null);
  const [liveUrlInput, setLiveUrlInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([getScanProofCard(scanId), getVerificationToken(scanId)])
      .then(([proofRes, tokenRes]) => {
        if (!active) return;
        setProof(proofRes);
        setVerifyInfo(tokenRes);
        setLiveUrlInput(tokenRes.live_url || '');
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load Proof Card');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scanId]);

  const isLiveVerified = verifyInfo?.verification_status === 'live_verified';

  const handleVerifyLive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveUrlInput.trim()) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await verifyLiveSite(scanId, liveUrlInput.trim());
      setVerifyInfo((prev) =>
        prev
          ? { ...prev, live_url: res.live_url, verification_status: res.verification_status }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live-site verification failed');
    } finally {
      setVerifying(false);
    }
  };

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await createScanProofCard(scanId);
      setProof(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create Proof Card');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePublic = async () => {
    if (!proof) return;
    setBusy(true);
    setError(null);
    try {
      const res = await updateScanProofCard(scanId, { is_public: !proof.is_public });
      setProof(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update visibility');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await updateScanProofCard(scanId, { regenerate: true });
      setProof(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate link');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteScanProofCard(scanId);
      setProof({ exists: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete Proof Card');
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  if (loading) {
    return (
      <section className="card">
        <div className="section-tag">Project Proof Card</div>
        <p className="subtitle">Loading Proof Card status…</p>
      </section>
    );
  }

  return (
    <section className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className="section-tag">Project Proof Card</div>
          <h2 style={{ margin: '4px 0 6px', fontSize: '1.25rem' }}>Shareable Project Proof</h2>
          <p className="subtitle" style={{ maxWidth: 640 }}>
            Generates a frozen public page at <code>/proof/&lt;id&gt;</code> showing tested features, commit SHA, and your{' '}
            <strong>self-taken, unsupervised</strong> Viva score. Never includes source code, secrets, credentials, or security findings.
          </p>
        </div>

        {!proof?.exists && (
          <button
            type="button"
            className="btn"
            onClick={handleCreate}
            disabled={busy || !isLiveVerified}
            title={!isLiveVerified ? 'Verify your live site below first' : undefined}
          >
            {busy ? 'Creating…' : 'Create Proof Card'}
          </button>
        )}
      </div>

      {!proof?.exists && verifyInfo && (
        <div
          className="flow-row"
          style={{
            marginTop: 16,
            padding: '16px 18px',
            borderColor: isLiveVerified ? 'rgba(34, 197, 94, 0.35)' : 'rgba(56, 189, 248, 0.3)',
            background: isLiveVerified ? 'rgba(34, 197, 94, 0.06)' : 'rgba(56, 189, 248, 0.05)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '0.96rem' }}>
              Step 1: Verify Live-Site Ownership
            </strong>
            <StatusPill tone={isLiveVerified ? 'emerald' : 'amber'}>
              {isLiveVerified ? 'Verified' : 'Verification Required'}
            </StatusPill>
          </div>

          {isLiveVerified ? (
            <p className="subtitle" style={{ marginTop: 8 }}>
              Live site <code>{verifyInfo.live_url}</code> is verified. Click <strong>Create Proof Card</strong> above to generate your public link.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
              <p className="subtitle" style={{ fontSize: '0.88rem', lineHeight: 1.55 }}>
                To prove you own the deployed site before publishing a Proof Card, host a text file at{' '}
                <code>{verifyInfo.file_path}</code> on your site with this exact content:
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <code style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  {verifyInfo.expected_content}
                </code>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                  onClick={() => copyText('token', verifyInfo.expected_content)}
                >
                  {copied === 'token' ? 'Copied!' : 'Copy Token'}
                </button>
              </div>

              <form onSubmit={handleVerifyLive} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 240 }}
                  type="text"
                  placeholder="https://your-app.vercel.app"
                  value={liveUrlInput}
                  onChange={(e) => setLiveUrlInput(e.target.value)}
                  required
                />
                <button type="submit" className="btn btn-secondary" disabled={verifying}>
                  {verifying ? 'Checking…' : 'Verify Live Site'}
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {error && <div className="error-box" style={{ marginTop: 12 }}>{error}</div>}

      {proof?.exists && proof.snapshot && (
        <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
          <div className="flow-row" style={{ marginBottom: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong>{proof.snapshot.project_name}</strong>
                <StatusPill tone={proof.is_public ? 'emerald' : 'neutral'}>
                  {proof.is_public ? 'Public' : 'Private'}
                </StatusPill>
                {proof.out_of_date && <StatusPill tone="amber">out of date</StatusPill>}
              </div>
              <div className="subtitle" style={{ marginTop: 4 }}>
                tested on <strong>{proof.snapshot.tested_on}</strong> · Commit{' '}
                <code>{proof.snapshot.commit_sha.slice(0, 12)}</code> · Viva:{' '}
                <strong>
                  {proof.snapshot.viva.score_correct}/{proof.snapshot.viva.score_total}
                </strong>{' '}
                ({proof.snapshot.viva.label})
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {proof.is_public && proof.proof_url && (
                <>
                  <a className="btn" href={proof.proof_url} target="_blank" rel="noreferrer">
                    Open Public Proof →
                  </a>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => copyText('link', `${window.location.origin}${proof.proof_url!}`)}
                  >
                    {copied === 'link' ? 'Copied!' : 'Copy Link'}
                  </button>
                </>
              )}
              <button type="button" className="btn btn-secondary" onClick={handleTogglePublic} disabled={busy}>
                {proof.is_public ? 'Make Private' : 'Make Public'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleRegenerate} disabled={busy}>
                Regenerate Link
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleDelete} disabled={busy}>
                Delete
              </button>
            </div>
          </div>

          {proof.snapshot.not_tested.length > 0 && (
            <div className="flow-row" style={{ marginBottom: 0 }}>
              <div className="pulse-label" style={{ marginBottom: 6 }}>
                Not Tested ({proof.snapshot.not_tested.length})
              </div>
              <div className="subtitle" style={{ fontSize: '0.85rem' }}>
                {proof.snapshot.not_tested.slice(0, 8).join(', ')}
                {proof.snapshot.not_tested.length > 8 ? ` (+${proof.snapshot.not_tested.length - 8} more)` : ''}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
