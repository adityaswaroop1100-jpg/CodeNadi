import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  compareScans,
  createScan,
  deleteTestCredentialsSetting,
  getAuthMe,
  getLiveTests,
  getScan,
  getScanExplain,
  getScanFindings,
  getScanGraph,
  getTestCredentialsSetting,
  listScans,
  logoutUser,
  rescanProject,
  runLiveTests,
  updateTestCredentialsSetting,
} from './api';
import { FeatureMap } from './components/FeatureMap';
import { HomeView } from './components/HomeView';
import { LiveTestPanel } from './components/LiveTestPanel';
import { ProjectOverview } from './components/ProjectOverview';
import { ProjectPitchPanel } from './components/ProjectPitchPanel';
import { PulseCards } from './components/PulseCards';
import { ScanDirectoryView } from './components/ScanDirectoryView';
import { SecurityExtrasPanel } from './components/SecurityExtrasPanel';
import { VivaPanel } from './components/VivaPanel';
import { IsometricBadge3D } from './components/Spatial3D';
import {
  GooeySvgFilter,
  LiquidTransition,
  ScrollProgressBar,
  WordReveal,
} from './components/motion';
import { SymbioteIntro } from './components/intro/SymbioteIntro';
import { AmbientSymbioteFrame, LiquidDrips, VenomCursor, VenomShaderBackground } from './components/symbiote';
import { Icon, StatusPill } from './components/ui';
import { SPRING_SNAPPY } from './motion/config';
import type {
  FindingItem,
  RescanComparison,
  ScanGraphResponse,
  ScanResponse,
  TestRunItem,
} from './types';

const ChangeGuardPanel = lazy(() =>
  import('./components/ChangeGuardPanel').then((m) => ({ default: m.ChangeGuardPanel })),
);
const ProofCardPanel = lazy(() =>
  import('./components/ProofCardPanel').then((m) => ({ default: m.ProofCardPanel })),
);

type PrimaryNav = 'home' | 'scans' | 'playground' | 'quizzes' | 'learn' | 'settings';
type ScanSubTab = 'overview' | 'pitch' | 'features' | 'tests' | 'viva' | 'changeguard' | 'proof' | 'security';

export function App() {
  const [primaryNav, setPrimaryNav] = useState<PrimaryNav>('home');
  const [scanTab, setScanTab] = useState<ScanSubTab>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [repoUrl, setRepoUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [ownershipConfirmed, setOwnershipConfirmed] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [currentScan, setCurrentScan] = useState<ScanResponse | null>(null);
  const [currentGraph, setCurrentGraph] = useState<ScanGraphResponse | null>(null);
  const [recentScans, setRecentScans] = useState<ScanResponse[]>([]);

  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testRuns, setTestRuns] = useState<TestRunItem[]>([]);

  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [comparison, setComparison] = useState<RescanComparison | null>(null);
  const [rescanning, setRescanning] = useState(false);

  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);

  const [authUser, setAuthUser] = useState<{ uid: number; usr: string } | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [githubOauthConfigured, setGithubOauthConfigured] = useState(false);
  const [explanations, setExplanations] = useState<
    { feature_id: string; ui_label: string; explanation: string; evidence_label: string }[]
  >([]);
  const [credOptIn, setCredOptIn] = useState(false);
  const [credHasSaved, setCredHasSaved] = useState(false);
  const [credRepoUrl, setCredRepoUrl] = useState('');
  const [credEmail, setCredEmail] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [credMsg, setCredMsg] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const STORAGE_KEY = 'codenadi_recent_scans_v1';

  const readCachedScans = (): ScanResponse[] => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  useEffect(() => {
    try {
      if (recentScans.length > 0) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(recentScans.slice(0, 6)));
      }
    } catch {
      // Ignore quota or storage errors
    }
  }, [recentScans]);

  useEffect(() => {
    const localCached = readCachedScans();
    if (localCached.length > 0) {
      setRecentScans((prev) => (prev.length > 0 ? prev : localCached));
    }
    listScans()
      .then((remote) => {
        if (remote.length > 0) {
          const byId = new Map(localCached.map((c) => [c.scan_id, c]));
          const merged = remote.map((r) => {
            const cached = byId.get(r.scan_id);
            if (!cached) return r;
            return {
              ...cached,
              ...r,
              features: r.features?.length ? r.features : cached.features,
              unresolved_guesses: r.unresolved_guesses?.length ? r.unresolved_guesses : cached.unresolved_guesses,
              project_brief: r.project_brief ?? cached.project_brief,
              graph_nodes: r.graph_nodes?.length ? r.graph_nodes : cached.graph_nodes,
              graph_edges: r.graph_edges?.length ? r.graph_edges : cached.graph_edges,
              findings: r.findings?.length ? r.findings : cached.findings,
              viva_questions: r.viva_questions?.length ? r.viva_questions : cached.viva_questions,
            };
          });
          setRecentScans(merged);
        }
      })
      .catch(() => {
        // Backend may not be running in isolated unit tests
      });
    getAuthMe()
      .then((res) => {
        setAuthUser(res.user);
        setAuthRequired(res.auth_required);
        setGithubOauthConfigured(Boolean(res.github_oauth_configured));
      })
      .catch(() => {});
    getTestCredentialsSetting()
      .then((cfg) => {
        setCredOptIn(cfg.opt_in);
        setCredHasSaved(cfg.has_credentials);
        if (cfg.repo_url) setCredRepoUrl(cfg.repo_url);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadScanDetails = async (scanId: number, targetNav: PrimaryNav = 'scans') => {
    const cached = recentScans.find((s) => s.scan_id === scanId) || (currentScan?.scan_id === scanId ? currentScan : null);
    const fallbackGraph: ScanGraphResponse | null = cached
      ? {
          scan_id: cached.scan_id,
          pulse_traced: cached.pulse_traced,
          nodes: cached.graph_nodes || [],
          edges: cached.graph_edges || [],
          features: cached.features || [],
          unresolved_guesses: cached.unresolved_guesses || [],
        }
      : null;

    // Open immediately from cached scan data (0ms delay), then refresh from API if warm
    if (cached) {
      setCurrentScan(cached);
      if (fallbackGraph) setCurrentGraph(fallbackGraph);
      setFindings(cached.findings || []);
      setPrimaryNav(targetNav);
      setScanTab('overview');
      setMobileNavOpen(false);
    }

    const [scanData, graphData, testsData, findingsData] = await Promise.all([
      getScan(scanId).catch(() => cached),
      getScanGraph(scanId).catch(() => fallbackGraph),
      getLiveTests(scanId).catch(() => ({ test_runs: [] })),
      getScanFindings(scanId).catch(() => ({ findings: cached?.findings || [] })),
    ]);
    if (!scanData) return;
    setCurrentScan(scanData);
    if (graphData) setCurrentGraph(graphData);
    setTestRuns(testsData.test_runs || []);
    setFindings(findingsData.findings || scanData.findings || []);
    if (!cached) {
      setPrimaryNav(targetNav);
      setScanTab('overview');
      setMobileNavOpen(false);
    }
    getScanExplain(scanId)
      .then((r) => setExplanations(r.explanations || []))
      .catch(() => setExplanations([]));
  };

  useEffect(() => {
    if ((primaryNav === 'playground' || primaryNav === 'quizzes' || primaryNav === 'learn') && !currentScan) {
      const latestCompleted = recentScans.find((s) => s.status === 'completed');
      if (latestCompleted) {
        loadScanDetails(latestCompleted.scan_id, primaryNav).catch(() => {});
      }
    }
  }, [primaryNav, currentScan, recentScans]);

  const handleStartScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    setTestError(null);
    setTestRuns([]);
    setScanning(true);
    try {
      const scan = await createScan({
        repo_url: repoUrl.trim(),
        live_url: liveUrl.trim() || undefined,
        ownership_confirmed: ownershipConfirmed,
      });
      setCurrentScan(scan);
      if (scan.is_supported) {
        const inlineGraph: ScanGraphResponse = {
          scan_id: scan.scan_id,
          pulse_traced: scan.pulse_traced,
          nodes: scan.graph_nodes || [],
          edges: scan.graph_edges || [],
          features: scan.features || [],
          unresolved_guesses: scan.unresolved_guesses || [],
        };
        const inlineFindings: FindingItem[] = scan.findings || [];

        // Immediately hydrate the dashboard from the atomic scan response (0ms extra wait)
        setCurrentGraph(inlineGraph);
        setFindings(inlineFindings);
        setComparison(null);
        setRecentScans((prev) => [scan, ...prev.filter((s) => s.scan_id !== scan.scan_id)]);
        setPrimaryNav('scans');
        setScanTab('overview');

        // Refresh optional background metadata without blocking the UI
        if (inlineFindings.length === 0) {
          getScanFindings(scan.scan_id)
            .then((r) => {
              if (r.findings?.length) setFindings(r.findings);
            })
            .catch(() => {});
        }
        getScanExplain(scan.scan_id)
          .then((r) => setExplanations(r.explanations || []))
          .catch(() => setExplanations([]));
        listScans()
          .then((scans) => {
            if (scans.length > 0) {
              const hasNew = scans.some((s) => s.scan_id === scan.scan_id);
              setRecentScans(hasNew ? scans : [scan, ...scans]);
            }
          })
          .catch(() => {});
      } else {
        setCurrentGraph(null);
        setFindings([]);
        setComparison(null);
        setRecentScans((prev) => [scan, ...prev.filter((s) => s.scan_id !== scan.scan_id)]);
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleTryDemo = () => {
    const supported = recentScans.find((s) => s.status === 'completed' || s.status === 'detected');
    if (supported) {
      loadScanDetails(supported.scan_id, 'scans');
      return;
    }
    setRepoUrl('https://github.com/supabase/supabase');
    setOwnershipConfirmed(false);
    setPrimaryNav('home');
  };

  const handleRunLiveTests = async (payload: {
    live_url: string;
    selected_feature_ids: string[];
    test_email?: string;
    test_password?: string;
  }) => {
    if (!currentScan) return;
    setTestError(null);
    setTesting(true);
    try {
      const res = await runLiveTests(currentScan.scan_id, payload);
      setTestRuns(res.test_runs);
      await loadScanDetails(currentScan.scan_id, primaryNav);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Live test failed');
    } finally {
      setTesting(false);
    }
  };

  const handleRescan = async () => {
    if (!currentScan) return;
    const beforeId = currentScan.scan_id;
    setRescanning(true);
    try {
      const newScan = await rescanProject(beforeId);
      await loadScanDetails(newScan.scan_id, 'scans');
      setScanTab('security');
      const diff = await compareScans(beforeId, newScan.scan_id);
      setComparison(diff);
      const scans = await listScans();
      setRecentScans(scans);
    } finally {
      setRescanning(false);
    }
  };

  // Global search results across scans, features, and sections
  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    const items: { id: string; label: string; kind: string; action: () => void }[] = [];

    const navMatches: { nav: PrimaryNav; label: string }[] = [
      { nav: 'home', label: 'Home & Repository Scanner' },
      { nav: 'scans', label: 'Scans & Feature Map' },
      { nav: 'playground', label: 'Live Test Playground' },
      { nav: 'quizzes', label: 'Viva Quizzes' },
      { nav: 'learn', label: 'Learn & Explanations' },
      { nav: 'settings', label: 'Settings & Privacy' },
    ];
    for (const nm of navMatches) {
      if (nm.label.toLowerCase().includes(q)) {
        items.push({
          id: `nav-${nm.nav}`,
          label: nm.label,
          kind: 'Page',
          action: () => {
            setPrimaryNav(nm.nav);
            setSearchFocused(false);
          },
        });
      }
    }

    for (const s of recentScans) {
      if (s.repo_url.toLowerCase().includes(q) || s.frameworks.join(' ').toLowerCase().includes(q)) {
        items.push({
          id: `scan-${s.scan_id}`,
          label: `#${s.scan_id} · ${s.repo_url.split('/').slice(-2).join('/')}`,
          kind: 'Scan',
          action: () => {
            loadScanDetails(s.scan_id, 'scans');
            setSearchFocused(false);
          },
        });
      }
    }

    if (currentScan) {
      for (const f of currentScan.features) {
        if (f.ui_label.toLowerCase().includes(q) || f.file_path.toLowerCase().includes(q)) {
          items.push({
            id: `feat-${f.feature_id}`,
            label: `${f.ui_label} (${f.file_path}:${f.line_number})`,
            kind: 'Feature',
            action: () => {
              setPrimaryNav('scans');
              setScanTab('features');
              setSearchFocused(false);
            },
          });
          if (items.length >= 10) break;
        }
      }
    }
    return items.slice(0, 8);
  }, [globalQuery, recentScans, currentScan]);

  const navTo = (tab: PrimaryNav) => {
    setPrimaryNav(tab);
    setMobileNavOpen(false);
  };

  const hasSupportedScan = Boolean(
    currentScan && currentScan.is_supported !== false && currentScan.status !== 'unsupported',
  );

  return (
    <MotionConfig reducedMotion="user">
    <VenomShaderBackground />
    <GooeySvgFilter />
    <ScrollProgressBar />
    <LiquidDrips />
    <AmbientSymbioteFrame />
    <VenomCursor />
    <SymbioteIntro />
    <div className="saas-frame">
      <AnimatePresence>
        {mobileNavOpen && (
          <motion.div
            className="venom-mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>
      {/* Left Collapsible Sidebar */}
      <aside
        className={`saas-sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileNavOpen ? 'mobile-open' : ''}`}
        aria-label="Primary navigation"
      >
        <div>
          <div className="sidebar-brand-row">
            <div className="brand-lockup">
              <div className="brand-mark brand-mark-img" aria-hidden="true">
                <img src="/codenadi-icon.png" alt="" className="brand-logo-img" />
              </div>
              {!sidebarCollapsed && (
                <span className="brand-name">
                  Code<span className="brand-name-accent">Nadi</span>
                </span>
              )}
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setSidebarCollapsed((c) => !c)}
            >
              <Icon name="collapse" size={15} />
            </button>
          </div>

          <nav className="nav-list">
            {(
              [
                { id: 'home', label: 'Home', icon: 'home', badge: null },
                { id: 'scans', label: 'Scans', icon: 'scans', badge: recentScans.length > 0 ? recentScans.length : null },
                { id: 'playground', label: 'Playground', icon: 'playground', badge: null },
                { id: 'quizzes', label: 'Quizzes', icon: 'quizzes', badge: currentScan ? currentScan.pulse_viva : null },
                { id: 'learn', label: 'Learn', icon: 'learn', badge: null },
                { id: 'settings', label: 'Settings', icon: 'settings', badge: null },
              ] as const
            ).map((item) => {
              const isActive = primaryNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => navTo(item.id)}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      className="nav-active-pill"
                      transition={SPRING_SNAPPY}
                      aria-hidden="true"
                    />
                  )}
                  <span className="nav-item-left" style={{ position: 'relative', zIndex: 1 }}>
                    <Icon name={item.icon} size={17} />
                    {!sidebarCollapsed && <span>{item.label}</span>}
                  </span>
                  {!sidebarCollapsed && item.badge !== null && (
                    <span className="nav-count" style={{ position: 'relative', zIndex: 1 }}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {!sidebarCollapsed && (
          <div className="sidebar-footer-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.84rem' }}>
              <Icon name="shield" size={14} />
              Static-Only Engine
            </div>
            <p className="subtitle" style={{ fontSize: '0.76rem', marginTop: 4 }}>
              Zero repo code execution. Cloned files &amp; test passwords are deleted after every run.
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%', justifyContent: 'center', marginTop: 10, padding: '6px 10px', fontSize: '0.78rem' }}
              onClick={() => setShowPrivacy((v) => !v)}
            >
              Privacy Policy
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Column */}
      <div className="saas-main">
        {/* Top Bar with Global Search + Alerts + User Profile */}
        <header className="saas-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen((o) => !o)}
            >
              <Icon name={mobileNavOpen ? 'close' : 'menu'} size={18} />
            </button>

            <div className="global-search-wrap">
              <div className="global-search-box">
                <Icon name="search" size={15} />
                <input
                  ref={searchInputRef}
                  type="text"
                  className="global-search-input"
                  aria-label="Global search"
                  placeholder="Search scans, features, or pages..."
                  value={globalQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                />
                <span className="kbd-hint">⌘K</span>
              </div>

              {searchFocused && globalQuery.trim() && (
                <div className="search-dropdown" role="listbox">
                  {searchResults.length === 0 ? (
                    <div className="subtitle" style={{ padding: '8px 10px' }}>
                      No matching scans, features, or pages.
                    </div>
                  ) : (
                    searchResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="search-result-btn"
                        onMouseDown={item.action}
                      >
                        <span>{item.label}</span>
                        <StatusPill tone="cyan">{item.kind}</StatusPill>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              aria-label="Notifications"
              onClick={() => {
                setShowAlerts((v) => !v);
                setShowProfileMenu(false);
              }}
            >
              <Icon name="bell" size={17} />
            </button>

            {showAlerts && (
              <div className="popover-menu" style={{ right: 44 }}>
                <div style={{ fontWeight: 700, fontSize: '0.84rem', padding: '6px 8px' }}>
                  Scan Alerts
                </div>
                {findings.length === 0 && recentScans.length === 0 ? (
                  <div className="subtitle" style={{ padding: '6px 8px' }}>
                    No alerts yet.
                  </div>
                ) : (
                  <>
                    {findings.slice(0, 3).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className="search-result-btn"
                        onClick={() => {
                          setPrimaryNav('scans');
                          setScanTab('security');
                          setShowAlerts(false);
                        }}
                      >
                        <span>{f.finding_type}</span>
                        <StatusPill tone="amber">{f.severity}</StatusPill>
                      </button>
                    ))}
                    {recentScans.slice(0, 2).map((s) => (
                      <button
                        key={s.scan_id}
                        type="button"
                        className="search-result-btn"
                        onClick={() => {
                          loadScanDetails(s.scan_id, 'scans');
                          setShowAlerts(false);
                        }}
                      >
                        <span>Scan #{s.scan_id}</span>
                        <StatusPill tone="emerald">{s.status}</StatusPill>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              className="avatar-btn"
              aria-label="User profile"
              onClick={() => {
                setShowProfileMenu((v) => !v);
                setShowAlerts(false);
              }}
            >
              <span className="avatar-circle">
                {authUser ? authUser.usr[0].toUpperCase() : 'G'}
              </span>
              <span>{authUser ? authUser.usr : 'Guest'}</span>
            </button>

            {showProfileMenu && (
              <div className="popover-menu">
                <div style={{ padding: '6px 10px', borderBottom: '1px solid var(--border)', marginBottom: 4 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                    {authUser ? authUser.usr : 'Local Workspace'}
                  </div>
                  <div className="subtitle" style={{ fontSize: '0.75rem' }}>
                    {authRequired ? 'GitHub Auth Enforced' : 'Dev Mode'}
                  </div>
                </div>
                {authUser && (
                  <button
                    type="button"
                    className="search-result-btn"
                    onClick={async () => {
                      await logoutUser();
                      setAuthUser(null);
                      setShowProfileMenu(false);
                    }}
                  >
                    Sign out
                  </button>
                )}
                <button
                  type="button"
                  className="search-result-btn"
                  onClick={() => {
                    setPrimaryNav('settings');
                    setShowProfileMenu(false);
                  }}
                >
                  Settings
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="saas-content">
          {showPrivacy && (
            <section className="card" data-testid="privacy-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Privacy &amp; Data Handling</h2>
                <button type="button" className="btn btn-secondary" onClick={() => setShowPrivacy(false)}>
                  Close
                </button>
              </div>
              <ul className="subtitle" style={{ margin: '10px 0 0', paddingLeft: 20, lineHeight: 1.65 }}>
                <li>CodeNadi never executes code from cloned repositories (static parsing only).</li>
                <li>Cloned repositories and in-memory test passwords are deleted immediately after each scan.</li>
                <li>Detected secrets are stored only as masked previews and stripped before any optional LLM call.</li>
                <li>Production scans require GitHub sign-in (least-privilege <code>read:user</code>) and live-site verification.</li>
              </ul>
            </section>
          )}

          {currentScan &&
            (currentScan.is_supported === false || currentScan.status === 'unsupported') && (
            <section className="card">
              <div className="error-box" style={{ marginTop: 0 }}>
                <strong>Unsupported Project:</strong>{' '}
                {currentScan.unsupported_reason || currentScan.error_message || 'This repository type is not supported.'}
              </div>
            </section>
          )}

          <LiquidTransition pageKey={primaryNav}>
          <Suspense fallback={<div className="venom-lazy-fallback">Loading workspace module…</div>}>

          {/* PAGE 1: HOME */}
          {primaryNav === 'home' && (
            <HomeView
              repoUrl={repoUrl}
              liveUrl={liveUrl}
              ownershipConfirmed={ownershipConfirmed}
              scanning={scanning}
              scanError={scanError}
              recentScans={recentScans}
              onRepoUrlChange={setRepoUrl}
              onLiveUrlChange={setLiveUrl}
              onOwnershipChange={setOwnershipConfirmed}
              onStartScan={handleStartScan}
              onTryDemo={handleTryDemo}
              onOpenScan={(id) => loadScanDetails(id, 'scans')}
              onNavigate={(tab) => navTo(tab)}
            />
          )}

          {/* PAGE 2: SCANS WORKSPACE */}
          {primaryNav === 'scans' && (
            <div>
              {hasSupportedScan && currentScan ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                    <div>
                      <div className="section-tag">Active Scan #{currentScan.scan_id}</div>
                      <h2 style={{ margin: '2px 0 0', fontSize: '1.35rem' }}>
                        {currentScan.repo_url.split('/').slice(-2).join('/')}
                      </h2>
                    </div>
                    {recentScans.length > 0 && (
                      <select
                        aria-label="Switch scan"
                        className="input"
                        style={{ width: 'auto', maxWidth: 260 }}
                        value={currentScan.scan_id}
                        onChange={(e) => {
                          const id = Number(e.target.value);
                          if (id) loadScanDetails(id, 'scans');
                        }}
                      >
                        {recentScans.map((s) => (
                          <option key={s.scan_id} value={s.scan_id}>
                            #{s.scan_id} · {s.repo_url.split('/').slice(-2).join('/')}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <PulseCards scan={currentScan} />

                  <div className="nav-pills" role="tablist" aria-label="Scan sections">
                    {(
                      [
                        ['overview', 'Overview & Stack'],
                        ['pitch', 'Summary & Pitch'],
                        ['features', `Feature Map (${currentScan.features.length})`],
                        ['tests', `Live Tests (${currentScan.pulse_verified})`],
                        ['viva', `Viva Quiz (${currentScan.pulse_viva})`],
                        ['changeguard', 'Change Guard'],
                        ['proof', 'Proof Card'],
                        ['security', `Security & Rescan (${findings.length})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={scanTab === key}
                        className={`nav-pill ${scanTab === key ? 'active' : ''}`}
                        onClick={() => setScanTab(key)}
                      >
                        {scanTab === key && (
                          <motion.span
                            layoutId="scan-tab-active-pill"
                            className="nav-pill-active-bg"
                            transition={SPRING_SNAPPY}
                            aria-hidden="true"
                          />
                        )}
                        <span style={{ position: 'relative', zIndex: 1 }}>{label}</span>
                      </button>
                    ))}
                  </div>

                  {scanTab === 'overview' && (
                    <ProjectOverview
                      scan={currentScan}
                      graph={currentGraph}
                      onNavigate={(t) => setScanTab(t)}
                    />
                  )}
                  {scanTab === 'pitch' && (
                    <ProjectPitchPanel scan={currentScan} graph={currentGraph} findings={findings} />
                  )}
                  {scanTab === 'features' && (
                    <FeatureMap
                      features={currentScan.features}
                      unresolvedGuesses={currentScan.unresolved_guesses}
                      graph={currentGraph}
                      scan={currentScan}
                    />
                  )}
                  {scanTab === 'tests' && (
                    <LiveTestPanel
                      scanId={currentScan.scan_id}
                      initialLiveUrl={currentScan.live_url}
                      features={currentScan.features}
                      testRuns={testRuns}
                      isRunning={testing}
                      error={testError}
                      onRunTests={handleRunLiveTests}
                    />
                  )}
                  {scanTab === 'viva' && (
                    <VivaPanel
                      scanId={currentScan.scan_id}
                      fallbackQuestions={currentScan.viva_questions}
                      onVivaScored={(pulseViva) =>
                        setCurrentScan((prev) => (prev ? { ...prev, pulse_viva: pulseViva } : prev))
                      }
                    />
                  )}
                  {scanTab === 'changeguard' && (
                    <ChangeGuardPanel scanId={currentScan.scan_id} />
                  )}
                  {scanTab === 'proof' && (
                    <ProofCardPanel scanId={currentScan.scan_id} />
                  )}
                  {scanTab === 'security' && (
                    <SecurityExtrasPanel
                      scanId={currentScan.scan_id}
                      findings={findings}
                      comparison={comparison}
                      rescanning={rescanning}
                      onRescan={handleRescan}
                    />
                  )}
                </>
              ) : (
                <ScanDirectoryView
                  scans={recentScans}
                  onSelectScan={(id) => loadScanDetails(id, 'scans')}
                  onNewScan={() => setPrimaryNav('home')}
                />
              )}
            </div>
          )}

          {/* PAGE 3: PLAYGROUND */}
          {primaryNav === 'playground' && (
            <div style={{ display: 'grid', gap: 18 }}>
              <section className="page-hero page-hero-cyan">
                <div className="page-hero-top">
                  <div>
                    <div className="section-tag">Live Test Studio</div>
                    <WordReveal as="h2" text="Playwright Browser" accentText="Verification" className="page-hero-title" />
                    <p className="subtitle" style={{ maxWidth: 620 }}>
                      Test traced user flows against your live deployed URL, verify HTTP 2xx responses and visible UI changes, and catch console errors automatically.
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
                    <IsometricBadge3D variant="playground" />
                    {recentScans.some((s) => s.status === 'completed') && (
                      <div style={{ minWidth: 220 }}>
                        <label className="pulse-label" htmlFor="playground-scan-select" style={{ display: 'block', marginBottom: 6 }}>
                          Active Project
                        </label>
                        <select
                          id="playground-scan-select"
                          className="input"
                          value={currentScan?.scan_id ?? ''}
                          onChange={(e) => {
                            const id = Number(e.target.value);
                            if (id) loadScanDetails(id, 'playground');
                          }}
                        >
                          {recentScans
                            .filter((s) => s.status === 'completed')
                            .map((s) => (
                              <option key={s.scan_id} value={s.scan_id}>
                                #{s.scan_id} · {s.repo_url.split('/').slice(-1)[0].replace(/\.git$/, '')}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {hasSupportedScan && currentScan ? (
                <LiveTestPanel
                  scanId={currentScan.scan_id}
                  initialLiveUrl={currentScan.live_url}
                  features={currentScan.features}
                  testRuns={testRuns}
                  isRunning={testing}
                  error={testError}
                  onRunTests={handleRunLiveTests}
                />
              ) : (
                <section className="card" style={{ marginBottom: 0 }}>
                  <div className="empty-state">
                    <Icon name="playground" size={28} />
                    <h3>No completed scan selected</h3>
                    <p className="subtitle">
                      Scan a repository on Home first so Playground can test its traced UI flows on your live URL.
                    </p>
                    <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => setPrimaryNav('home')}>
                      Go to Home Scanner
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* PAGE 4: QUIZZES */}
          {primaryNav === 'quizzes' && (
            <div style={{ display: 'grid', gap: 18 }}>
              <section className="page-hero page-hero-purple">
                <div className="page-hero-top">
                  <div>
                    <div className="section-tag">Viva Challenge Arena</div>
                    <WordReveal as="h2" text="Prove You Understand" accentText="Your Code" className="page-hero-title" />
                    <p className="subtitle" style={{ maxWidth: 620 }}>
                      Answer graph-backed multiple-choice and rubric-graded questions generated directly from your repository&apos;s buttons, functions, and tables.
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
                    <IsometricBadge3D variant="quizzes" />
                    {recentScans.some((s) => s.status === 'completed') && (
                      <div style={{ minWidth: 220 }}>
                        <label className="pulse-label" htmlFor="quiz-scan-select" style={{ display: 'block', marginBottom: 6 }}>
                          Active Project
                        </label>
                        <select
                          id="quiz-scan-select"
                          className="input"
                          value={currentScan?.scan_id ?? ''}
                          onChange={(e) => {
                            const id = Number(e.target.value);
                            if (id) loadScanDetails(id, 'quizzes');
                          }}
                        >
                          {recentScans
                            .filter((s) => s.status === 'completed')
                            .map((s) => (
                              <option key={s.scan_id} value={s.scan_id}>
                                #{s.scan_id} · {s.repo_url.split('/').slice(-1)[0].replace(/\.git$/, '')}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {hasSupportedScan && currentScan ? (
                <>
                  <PulseCards scan={currentScan} />
                  <VivaPanel
                    scanId={currentScan.scan_id}
                    fallbackQuestions={currentScan.viva_questions}
                    onVivaScored={(pulseViva) =>
                      setCurrentScan((prev) => (prev ? { ...prev, pulse_viva: pulseViva } : prev))
                    }
                  />
                </>
              ) : (
                <section className="card" style={{ marginBottom: 0 }}>
                  <div className="empty-state">
                    <Icon name="quizzes" size={28} />
                    <h3>No completed scan selected</h3>
                    <p className="subtitle">
                      Scan a repository on Home first to generate project-specific Viva questions.
                    </p>
                    <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => setPrimaryNav('home')}>
                      Go to Home Scanner
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* PAGE 5: LEARN */}
          {primaryNav === 'learn' && (
            <div style={{ display: 'grid', gap: 18 }}>
              <section className="page-hero page-hero-cyan">
                <div className="page-hero-top">
                  <div>
                    <div className="section-tag">Learn &amp; Study Guide</div>
                    <h2 className="page-hero-title">
                      {hasSupportedScan && currentScan
                        ? `Understand ${currentScan.repo_url.split('/').slice(-1)[0].replace(/\.git$/, '')} in Simple Words`
                        : 'How CodeNadi Analyses Your Project'}
                    </h2>
                    <p className="subtitle" style={{ maxWidth: 640 }}>
                      {hasSupportedScan && currentScan
                        ? 'A beginner-friendly walkthrough of what your project does, how each screen works, and how to explain it confidently in a demo or viva.'
                        : 'Every scan turns your repository into a verifiable code graph, runs safe live browser checks, and generates a Viva quiz & pitch—with zero execution of your repo code.'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                    <IsometricBadge3D variant="learn" />
                    {recentScans.some((s) => s.status === 'completed') && (
                      <div style={{ minWidth: 210 }}>
                        <label className="pulse-label" htmlFor="learn-scan-select" style={{ display: 'block', marginBottom: 6 }}>
                          Active Project
                        </label>
                        <select
                          id="learn-scan-select"
                          className="input"
                          value={currentScan?.scan_id ?? ''}
                          onChange={(e) => {
                            const id = Number(e.target.value);
                            if (id) loadScanDetails(id, 'learn');
                          }}
                        >
                          {recentScans
                            .filter((s) => s.status === 'completed')
                            .map((s) => (
                              <option key={s.scan_id} value={s.scan_id}>
                                #{s.scan_id} · {s.repo_url.split('/').slice(-1)[0].replace(/\.git$/, '')}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                    {hasSupportedScan && currentScan ? (
                      <button type="button" className="btn" onClick={() => setPrimaryNav('quizzes')}>
                        Practice Viva Quiz →
                      </button>
                    ) : (
                      <button type="button" className="btn" onClick={() => setPrimaryNav('home')}>
                        <Icon name="plus" size={16} />
                        Scan a Project
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {hasSupportedScan && currentScan ? (
                <>
                  <section className="card" style={{ marginBottom: 0 }}>
                    <div className="section-tag">3-Step Study Checklist</div>
                    <h3 style={{ margin: '4px 0 12px', fontSize: '1.15rem' }}>How to Explain This Project Clearly</h3>
                    <div className="learn-grid">
                      <div className="rule-row">
                        <StatusPill tone="emerald">1. Purpose</StatusPill>
                        <span>
                          Start with the problem this app solves and who uses it—read the <strong>What This Project Does</strong> section below.
                        </span>
                      </div>
                      <div className="rule-row">
                        <StatusPill tone="cyan">2. User Flow</StatusPill>
                        <span>
                          Pick 2–3 real buttons from the walkthrough below and trace what happens when clicked (screen update, API call, or database table).
                        </span>
                      </div>
                      <div className="rule-row">
                        <StatusPill tone="purple">3. Self-Check</StatusPill>
                        <span>
                          Switch to <strong>Quizzes</strong> to answer 10 focused Viva questions and make sure you can answer judge questions without notes.
                        </span>
                      </div>
                    </div>
                  </section>

                  <ProjectPitchPanel scan={currentScan} graph={currentGraph} findings={findings} />

                  {explanations.length > 0 && (
                    <section className="card" style={{ marginTop: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                        <div>
                          <div className="section-tag">Plain-Language Walkthrough</div>
                          <h2 style={{ margin: '4px 0 0', fontSize: '1.2rem' }}>
                            Key Controls Explained Simply
                          </h2>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setPrimaryNav('scans');
                            setScanTab('features');
                          }}
                        >
                          Open Full Feature Map →
                        </button>
                      </div>
                      {explanations
                        .filter(
                          (ex) =>
                            ex.ui_label &&
                            ex.ui_label.trim().length > 2 &&
                            !/^button\s*\(/i.test(ex.ui_label) &&
                            !/^div\s*\(/i.test(ex.ui_label) &&
                            !/^document\./i.test(ex.ui_label),
                        )
                        .sort((a, b) => (a.evidence_label === 'Guess' ? 1 : 0) - (b.evidence_label === 'Guess' ? 1 : 0))
                        .slice(0, 10)
                        .map((ex) => (
                          <div key={ex.feature_id} className="flow-row">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong>{ex.ui_label.replace(/\s*\(onClick\)|\s*\(onSubmit\)/gi, '')}</strong>
                              <StatusPill tone={ex.evidence_label === 'Guess' ? 'amber' : 'cyan'}>
                                {ex.evidence_label}
                              </StatusPill>
                            </div>
                            <p className="subtitle" style={{ marginTop: 6, color: 'var(--text)', lineHeight: 1.65 }}>
                              {ex.explanation}
                            </p>
                          </div>
                        ))}
                    </section>
                  )}
                </>
              ) : (
                <>

                  <section className="card" style={{ marginBottom: 0 }}>
                    <div className="section-tag">4-Stage Pipeline</div>
                    <h3 style={{ margin: '4px 0 12px' }}>From Source Code to Understanding</h3>
                    <div className="pipeline-grid">
                      <div className="pipeline-step">
                        <div className="pipeline-num">1</div>
                        <strong>Tree-sitter AST</strong>
                        <p className="subtitle">Parses routes, JSX/HTML handlers, functions, and Supabase calls without running repo code.</p>
                      </div>
                      <div className="pipeline-step">
                        <div className="pipeline-num">2</div>
                        <strong>NetworkX Graph</strong>
                        <p className="subtitle">Links UI actions to functions and database tables; unresolvable paths are marked Guess.</p>
                      </div>
                      <div className="pipeline-step">
                        <div className="pipeline-num">3</div>
                        <strong>Playwright Pulse</strong>
                        <p className="subtitle">Verifies real requests, HTTP 2xx responses, visible UI changes, and zero console errors.</p>
                      </div>
                      <div className="pipeline-step">
                        <div className="pipeline-num">4</div>
                        <strong>Viva &amp; Pitch</strong>
                        <p className="subtitle">Generates project-specific quizzes and a hackathon-ready summary from real graph facts.</p>
                      </div>
                    </div>
                  </section>

                  <div className="learn-grid">
                    <section className="card" style={{ marginBottom: 0 }}>
                      <div className="section-tag">Evidence Labels</div>
                      <h3 style={{ margin: '4px 0 12px' }}>How to Read Every Result</h3>
                      <div style={{ display: 'grid', gap: 10 }}>
                        <div className="rule-row">
                          <StatusPill tone="emerald">Verified (tested)</StatusPill>
                          <span>Tested live in Playwright: expected request fired, HTTP succeeded, UI changed, and zero console errors.</span>
                        </div>
                        <div className="rule-row">
                          <StatusPill tone="cyan">Found in code</StatusPill>
                          <span>Statically traced from UI button/form to a concrete handler, state setter, route, or Supabase table with file &amp; line.</span>
                        </div>
                        <div className="rule-row">
                          <StatusPill tone="amber">Guess</StatusPill>
                          <span>Handler exists in JSX but could not be resolved cleanly to an action or backend target—flagged transparently.</span>
                        </div>
                      </div>
                    </section>

                    <section className="card" style={{ marginBottom: 0 }}>
                      <div className="section-tag">Safety Guarantees</div>
                      <h3 style={{ margin: '4px 0 12px' }}>Built for Safe Student &amp; Hackathon Use</h3>
                      <div style={{ display: 'grid', gap: 10 }}>
                        <div className="rule-row">
                          <StatusPill tone="purple">Static-Only</StatusPill>
                          <span>Cloned repositories are parsed with Tree-sitter and never executed or installed.</span>
                        </div>
                        <div className="rule-row">
                          <StatusPill tone="cyan">Non-Destructive</StatusPill>
                          <span>Delete and payment actions are skipped automatically and labelled <strong>not tested by design</strong>.</span>
                        </div>
                        <div className="rule-row">
                          <StatusPill tone="emerald">Zero Retention</StatusPill>
                          <span>Cloned files and test credentials are deleted immediately after every scan, and secrets are masked.</span>
                        </div>
                      </div>
                    </section>
                  </div>
                </>
              )}
            </div>
          )}

          {/* PAGE 6: SETTINGS */}
          {primaryNav === 'settings' && (
            <div style={{ display: 'grid', gap: 18 }}>
              <section className="page-hero page-hero-emerald">
                <div className="page-hero-top">
                  <div>
                    <div className="section-tag">Workspace Settings</div>
                    <WordReveal as="h2" text="Account, Engine &" accentText="Safety Controls" className="page-hero-title" />
                    <p className="subtitle" style={{ maxWidth: 640 }}>
                      Manage your GitHub session, inspect CodeNadi&apos;s deterministic analysis engine, and review privacy &amp; retention guardrails.
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                    <IsometricBadge3D variant="settings" />
                    <StatusPill tone={authUser ? 'emerald' : 'cyan'}>
                      {authUser ? `Signed in: ${authUser.usr}` : 'Local Workspace Mode'}
                    </StatusPill>
                  </div>
                </div>
              </section>

              <div className="settings-grid">
                <section className="card" style={{ marginBottom: 0 }}>
                  <div className="section-tag">Workspace Isolation</div>
                  <h2 style={{ margin: '4px 0 8px', fontSize: '1.18rem' }}>Private Browser Workspace</h2>
                  <p className="subtitle" style={{ marginBottom: 14 }}>
                    Active workspace: <strong>{authUser ? authUser.usr : 'Isolated Local Workspace'}</strong>
                  </p>
                  <div className="rule-row" style={{ marginBottom: 0 }}>
                    <StatusPill tone="emerald">Per-Device Isolation</StatusPill>
                    <span>
                      Your scans are scoped to a signed <code>HttpOnly</code> workspace cookie on this browser—other devices cannot view your projects.
                    </span>
                  </div>
                  {authUser && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ marginTop: 14 }}
                      onClick={async () => {
                        await logoutUser();
                        setAuthUser(null);
                      }}
                    >
                      Sign out
                    </button>
                  )}
                </section>

                <section className="card" style={{ marginBottom: 0 }}>
                  <div className="section-tag">Analysis &amp; Grading Engine</div>
                  <h2 style={{ margin: '4px 0 8px', fontSize: '1.18rem' }}>Deterministic Core</h2>
                  <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                    <div className="rule-row">
                      <StatusPill tone="cyan">Parser</StatusPill>
                      <span>Tree-sitter AST + NetworkX call graph (works offline with zero LLM key).</span>
                    </div>
                    <div className="rule-row">
                      <StatusPill tone="purple">Viva Grader</StatusPill>
                      <span>Exact-match MCQ + deterministic Graph-Rubric engine for free-text answers.</span>
                    </div>
                    <div className="rule-row">
                      <StatusPill tone="emerald">Extras</StatusPill>
                      <span>Gitleaks secret scan + SQL migration Row-Level Security (RLS) audit.</span>
                    </div>
                  </div>
                </section>
              </div>

              <section className="card" style={{ marginBottom: 0 }}>
                <div className="section-tag">Change Guard · Webhook Credentials</div>
                <h2 style={{ margin: '4px 0 8px', fontSize: '1.18rem' }}>
                  Dedicated Test Account for Push Webhooks (Optional Opt-In)
                </h2>
                <p className="subtitle" style={{ marginBottom: 14 }}>
                  By default, CodeNadi deletes test credentials after every scan and push webhooks run{' '}
                  <strong>code-diff checks only</strong>. Only if you explicitly opt in below, a dedicated test account is stored encrypted so push webhooks can also run live browser checks.
                </p>

                <div style={{ display: 'grid', gap: 10, maxWidth: 560 }}>
                  <input
                    className="input"
                    type="text"
                    placeholder="Repository URL (optional)"
                    value={credRepoUrl}
                    onChange={(e) => setCredRepoUrl(e.target.value)}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <input
                      className="input"
                      type="email"
                      placeholder="Dedicated test email"
                      value={credEmail}
                      onChange={(e) => setCredEmail(e.target.value)}
                    />
                    <input
                      className="input"
                      type="password"
                      placeholder="Dedicated test password"
                      value={credPassword}
                      onChange={(e) => setCredPassword(e.target.value)}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        setCredMsg(null);
                        try {
                          const res = await updateTestCredentialsSetting({
                            opt_in: true,
                            repo_url: credRepoUrl || undefined,
                            test_email: credEmail,
                            test_password: credPassword,
                          });
                          setCredOptIn(res.opt_in);
                          setCredHasSaved(res.has_credentials);
                          setCredPassword('');
                          setCredMsg('Encrypted dedicated test account saved.');
                        } catch (err) {
                          setCredMsg(err instanceof Error ? err.message : 'Failed to save');
                        }
                      }}
                    >
                      Save Encrypted Opt-In Account
                    </button>
                    {credOptIn && credHasSaved && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={async () => {
                          const res = await deleteTestCredentialsSetting();
                          setCredOptIn(res.opt_in);
                          setCredHasSaved(res.has_credentials);
                          setCredMsg('Stored test credentials deleted.');
                        }}
                      >
                        Delete Stored Credentials
                      </button>
                    )}
                    <StatusPill tone={credOptIn && credHasSaved ? 'emerald' : 'neutral'}>
                      {credOptIn && credHasSaved ? 'Opt-In Encrypted Active' : 'Code-Diff Only (Default)'}
                    </StatusPill>
                  </div>
                  {credMsg && <div className="subtitle">{credMsg}</div>}
                </div>
              </section>

              <section className="card" style={{ marginBottom: 0 }}>
                <div className="section-tag">Privacy &amp; Safety</div>
                <h2 style={{ margin: '4px 0 12px', fontSize: '1.18rem' }}>Data Retention &amp; Security Rules</h2>
                <div className="settings-grid">
                  <div className="rule-row">
                    <StatusPill tone="emerald">Auto Cleanup</StatusPill>
                    <span>Cloned repositories and in-memory test passwords are deleted immediately after every scan.</span>
                  </div>
                  <div className="rule-row">
                    <StatusPill tone="amber">Safe Browser Tests</StatusPill>
                    <span>Delete and payment actions are skipped automatically as <strong>not tested by design</strong>.</span>
                  </div>
                  <div className="rule-row">
                    <StatusPill tone="rose">Secret Masking</StatusPill>
                    <span>Secrets detected by Gitleaks are stored only as masked previews and redacted from logs and prompts.</span>
                  </div>
                  <div className="rule-row">
                    <StatusPill tone="cyan">SSRF Protection</StatusPill>
                    <span>Private/internal IP ranges are blocked by default; only public repositories and verified live URLs are scanned.</span>
                  </div>
                </div>
              </section>
            </div>
          )}
          </Suspense>
          </LiquidTransition>
        </main>
      </div>
    </div>
    </MotionConfig>
  );
}

export default App;
