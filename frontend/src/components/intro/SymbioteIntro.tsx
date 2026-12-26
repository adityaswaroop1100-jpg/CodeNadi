import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  type AnimationPlaybackControls,
} from 'motion/react';
import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { EASE_VENOM, isTouchOrMobile } from '../../motion/config';

const SymbioteIntroCanvas = lazy(() => import('./SymbioteIntroCanvas'));

export const INTRO_SESSION_KEY = 'codenadi_symbiote_intro_v1';
const INTRO_DURATION_S = 3.5;
/** Progress at which the tear-open begins (2.8s of 3.5s). */
const REVEAL_AT = 0.8;

type IntroMode = 'checking' | 'webgl' | 'fade' | 'skip-session';

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function hasSeenIntro(): boolean {
  try {
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markIntroSeen() {
  try {
    window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // Storage unavailable (private mode): the intro simply plays again.
  }
}

class CanvasErrorBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export interface SymbioteIntroProps {
  /** Ignore the once-per-session rule (used by the preview's Replay button). */
  force?: boolean;
  /** Fires when the tear-open begins (2.8s) — use it to float hero elements in. */
  onReveal?: () => void;
  /** Fires once the overlay has fully gone. */
  onComplete?: () => void;
}

/**
 * Cinematic 3.5s symbiote opening sequence.
 * - WebGL metaball shader (React Three Fiber), progress driven by Framer Motion animate().
 * - Skip button visible from frame one (also Esc / Enter / Space).
 * - Plays once per session; page content renders underneath immediately.
 * - Simple fade for reduced-motion users or when WebGL is unavailable / fails.
 */
export function SymbioteIntro({ force = false, onReveal, onComplete }: SymbioteIntroProps) {
  const reduced = useReducedMotion();
  const [mode, setMode] = useState<IntroMode>('checking');
  const [visible, setVisible] = useState(true);
  const [revealed, setRevealed] = useState(false);
  const progress = useMotionValue(0);
  const controlsRef = useRef<AnimationPlaybackControls | null>(null);
  const finishedRef = useRef(false);
  const revealedRef = useRef(false);
  const onRevealRef = useRef(onReveal);
  const onCompleteRef = useRef(onComplete);
  onRevealRef.current = onReveal;
  onCompleteRef.current = onComplete;

  const fireReveal = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    setRevealed(true);
    onRevealRef.current?.();
  }, []);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    fireReveal();
    setVisible(false);
  }, [fireReveal]);

  // Decide which experience to play (exactly once per mount).
  const decidedRef = useRef(false);
  useEffect(() => {
    if (decidedRef.current) return;
    decidedRef.current = true;
    const isJsdom =
      typeof navigator !== 'undefined' && navigator.userAgent?.toLowerCase().includes('jsdom');
    if (isJsdom || (!force && hasSeenIntro())) {
      setMode('skip-session');
      return;
    }
    markIntroSeen();
    const prefersReduced =
      reduced ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setMode(prefersReduced || !supportsWebGL() ? 'fade' : 'webgl');
  }, [force, reduced]);

  // Session already played: hand control straight back.
  useEffect(() => {
    if (mode !== 'skip-session') return;
    revealedRef.current = true;
    onRevealRef.current?.();
    onCompleteRef.current?.();
  }, [mode]);

  // Reduced motion / no WebGL: quick, calm fade.
  useEffect(() => {
    if (mode !== 'fade') return;
    fireReveal();
    const t = window.setTimeout(finish, 450);
    return () => window.clearTimeout(t);
  }, [mode, finish, fireReveal]);

  // Main timeline: animate() drives the shader's progress uniform.
  useEffect(() => {
    if (mode !== 'webgl') return;
    progress.set(0);
    const unsubscribe = progress.on('change', (v) => {
      if (v >= REVEAL_AT) fireReveal();
    });
    const controls = animate(progress, 1, { duration: INTRO_DURATION_S, ease: 'linear' });
    controlsRef.current = controls;
    controls.then(finish);
    return () => {
      unsubscribe();
      controls.stop();
    };
  }, [mode, progress, finish, fireReveal]);

  const skip = useCallback(() => {
    if (finishedRef.current) return;
    if (mode !== 'webgl') {
      finish();
      return;
    }
    controlsRef.current?.stop();
    const from = Math.max(progress.get(), REVEAL_AT);
    progress.set(from);
    fireReveal();
    const fast = animate(progress, 1, { duration: 0.45, ease: EASE_VENOM });
    controlsRef.current = fast;
    fast.then(finish);
  }, [mode, progress, finish, fireReveal]);

  useEffect(() => {
    if (!visible || mode === 'skip-session') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        skip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, mode, skip]);

  const fallBackToFade = useCallback(() => {
    controlsRef.current?.stop();
    setMode('fade');
  }, []);

  if (mode === 'skip-session') return null;

  const dpr = isTouchOrMobile() ? 0.5 : Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 1);

  return (
    <AnimatePresence onExitComplete={() => onCompleteRef.current?.()}>
      {visible && (
        <motion.div
          key="symbiote-intro"
          className="sym-intro-root"
          style={{ pointerEvents: revealed ? 'none' : 'auto' }}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: mode === 'fade' ? 0.5 : 0.35, ease: EASE_VENOM } }}
          role="presentation"
        >
          {mode === 'webgl' ? (
            <CanvasErrorBoundary onError={fallBackToFade}>
              <Suspense fallback={<div className="sym-intro-solid" />}>
                <SymbioteIntroCanvas progress={progress} dpr={dpr} onContextLost={fallBackToFade} />
              </Suspense>
            </CanvasErrorBoundary>
          ) : (
            <motion.div
              className="sym-intro-solid"
              initial={{ opacity: 1 }}
              animate={{ opacity: mode === 'fade' ? 0 : 1 }}
              transition={{ duration: 0.45, ease: EASE_VENOM }}
            />
          )}

          <motion.button
            type="button"
            className="sym-intro-skip"
            style={{ pointerEvents: 'auto' }}
            onClick={skip}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: revealed ? 0 : 1, y: 0 }}
            transition={{ duration: 0.3, ease: EASE_VENOM }}
            aria-label="Skip intro"
          >
            Skip
            <span className="sym-intro-skip-key mono">Esc</span>
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default SymbioteIntro;
