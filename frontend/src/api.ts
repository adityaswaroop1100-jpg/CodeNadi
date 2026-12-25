import type {
  ChangeGuardResponse,
  FindingItem,
  LiveTestResponse,
  ProofCardResponse,
  RescanComparison,
  ScanGraphResponse,
  ScanResponse,
  TestCredentialsSetting,
  VivaQuestion,
  VivaSubmitResponse,
} from './types';

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore parse failure
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function createScan(payload: {
  repo_url: string;
  live_url?: string;
  ownership_confirmed: boolean;
}): Promise<ScanResponse> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 55000) : null;
  try {
    const res = await fetch('/api/scans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : {}),
    });
    return await handleJson<ScanResponse>(res);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Scan timed out after 55s. Try a smaller repository or retry.');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function listScans(): Promise<ScanResponse[]> {
  const res = await fetch('/api/scans');
  return handleJson<ScanResponse[]>(res);
}

export async function getScan(scanId: number): Promise<ScanResponse> {
  const res = await fetch(`/api/scans/${scanId}`);
  return handleJson<ScanResponse>(res);
}

export async function getScanGraph(scanId: number): Promise<ScanGraphResponse> {
  const res = await fetch(`/api/scans/${scanId}/graph`);
  return handleJson<ScanGraphResponse>(res);
}

export async function runLiveTests(
  scanId: number,
  payload: {
    live_url?: string;
    selected_feature_ids?: string[];
    test_email?: string;
    test_password?: string;
  },
): Promise<LiveTestResponse> {
  const res = await fetch(`/api/scans/${scanId}/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<LiveTestResponse>(res);
}

export async function getLiveTests(scanId: number): Promise<LiveTestResponse> {
  const res = await fetch(`/api/scans/${scanId}/tests`);
  return handleJson<LiveTestResponse>(res);
}

export async function startViva(
  scanId: number,
  includeFreeText = false,
): Promise<{ session_id: number; scan_id: number; questions: VivaQuestion[] }> {
  const res = await fetch(`/api/scans/${scanId}/viva/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ include_free_text: includeFreeText }),
  });
  return handleJson(res);
}

export async function submitViva(
  scanId: number,
  sessionId: number,
  answers: Record<string, string>,
): Promise<VivaSubmitResponse> {
  const res = await fetch(`/api/scans/${scanId}/viva/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, answers }),
  });
  return handleJson<VivaSubmitResponse>(res);
}

export async function getScanFindings(
  scanId: number,
): Promise<{ scan_id: number; findings: FindingItem[] }> {
  const res = await fetch(`/api/scans/${scanId}/findings`);
  return handleJson(res);
}

export async function rescanProject(scanId: number): Promise<ScanResponse> {
  const res = await fetch(`/api/scans/${scanId}/rescan`, { method: 'POST' });
  return handleJson<ScanResponse>(res);
}

export async function compareScans(
  beforeScanId: number,
  afterScanId: number,
): Promise<RescanComparison> {
  const res = await fetch(`/api/scans/${beforeScanId}/compare/${afterScanId}`);
  return handleJson<RescanComparison>(res);
}

export async function getAuthMe(): Promise<{
  user: { uid: number; usr: string } | null;
  auth_required: boolean;
  github_oauth_configured?: boolean;
}> {
  const res = await fetch('/api/auth/me');
  return handleJson(res);
}

export async function logoutUser(): Promise<{ ok: boolean }> {
  const res = await fetch('/api/auth/logout', { method: 'POST' });
  return handleJson(res);
}

export async function getScanExplain(scanId: number): Promise<{
  scan_id: number;
  llm_used: boolean;
  explanations: { feature_id: string; ui_label: string; explanation: string; evidence_label: string }[];
}> {
  const res = await fetch(`/api/scans/${scanId}/explain`);
  return handleJson(res);
}

export async function getChangeGuard(
  scanId: number,
  baselineScanId?: number,
): Promise<ChangeGuardResponse> {
  const qs = baselineScanId ? `?baseline_scan_id=${baselineScanId}` : '';
  const res = await fetch(`/api/scans/${scanId}/change-guard${qs}`);
  return handleJson<ChangeGuardResponse>(res);
}

export async function getTestCredentialsSetting(): Promise<TestCredentialsSetting> {
  const res = await fetch('/api/settings/test-credentials');
  return handleJson<TestCredentialsSetting>(res);
}

export async function updateTestCredentialsSetting(payload: {
  opt_in: boolean;
  repo_url?: string;
  test_email?: string;
  test_password?: string;
}): Promise<TestCredentialsSetting> {
  const res = await fetch('/api/settings/test-credentials', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<TestCredentialsSetting>(res);
}

export async function deleteTestCredentialsSetting(): Promise<TestCredentialsSetting> {
  const res = await fetch('/api/settings/test-credentials', { method: 'DELETE' });
  return handleJson<TestCredentialsSetting>(res);
}

export async function getScanProofCard(scanId: number): Promise<ProofCardResponse> {
  const res = await fetch(`/api/scans/${scanId}/proof`);
  return handleJson<ProofCardResponse>(res);
}

export async function createScanProofCard(scanId: number): Promise<ProofCardResponse> {
  const res = await fetch(`/api/scans/${scanId}/proof`, { method: 'POST' });
  return handleJson<ProofCardResponse>(res);
}

export async function updateScanProofCard(
  scanId: number,
  payload: { is_public?: boolean; regenerate?: boolean },
): Promise<ProofCardResponse> {
  const res = await fetch(`/api/scans/${scanId}/proof`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<ProofCardResponse>(res);
}

export async function deleteScanProofCard(scanId: number): Promise<{ deleted: boolean }> {
  const res = await fetch(`/api/scans/${scanId}/proof`, { method: 'DELETE' });
  return handleJson<{ deleted: boolean }>(res);
}

export async function getVerificationToken(scanId: number): Promise<{
  scan_id: number;
  live_url: string | null;
  verification_token: string;
  verification_status: string;
  file_path: string;
  expected_content: string;
}> {
  const res = await fetch(`/api/scans/${scanId}/verification-token`);
  return handleJson(res);
}

export async function verifyLiveSite(
  scanId: number,
  liveUrl: string,
): Promise<{ scan_id: number; live_url: string; verification_status: string }> {
  const res = await fetch(`/api/scans/${scanId}/verify-live`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ live_url: liveUrl }),
  });
  return handleJson(res);
}
