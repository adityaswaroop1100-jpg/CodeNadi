import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'motion/react';
import { useEffect, useState } from 'react';
import {
  DURATIONS,
  EASE_LIQUID,
  SPRING_CURSOR,
  SPRING_PROGRESS,
  isTouchOrMobile,
} from '../../motion/config';

/** Top scroll-linked progress bar using useScroll + useSpring (scaleX GPU-only). */
export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, SPRING_PROGRESS);
  const reduced = useReducedMotion();

  if (reduced) return null;

  return (
    <motion.div
      className="venom-scroll-progress"
      style={{ scaleX }}
      aria-hidden="true"
    />
  );
}

/**
 * Desktop-only organic blob cursor that morphs smoothly over interactive targets.
 * Automatically disabled on touch/mobile devices and when prefers-reduced-motion is enabled.
 */
export function BlobCursor() {
  const reduced = useReducedMotion();
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hoverInteractive, setHoverInteractive] = useState(false);

  const rawX = useMotionValue(-100);
  const rawY = useMotionValue(-100);
  const x = useSpring(rawX, SPRING_CURSOR);
  const y = useSpring(rawY, SPRING_CURSOR);

  useEffect(() => {
    if (reduced || isTouchOrMobile()) {
      setEnabled(false);
      return;
    }
    setEnabled(true);

    const onMove = (e: MouseEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
      setVisible(true);
      const target = e.target as HTMLElement | null;
      const interactive = Boolean(
        target?.closest('button, a, input, select, textarea, [role="button"], [role="tab"]'),
      );
      setHoverInteractive(interactive);
    };
    const onLeave = () => setVisible(false);

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
    };
  }, [reduced, rawX, rawY]);

  if (!enabled || reduced) return null;

  return (
    <motion.div
      className={`venom-blob-cursor ${hoverInteractive ? 'is-interactive' : ''}`}
      style={{ x, y }}
      animate={{
        opacity: visible ? 1 : 0,
        scale: hoverInteractive ? 1.55 : 1,
      }}
      transition={{ duration: 0.18 }}
      aria-hidden="true"
    />
  );
}

/**
 * Short (<1.25s), skippable Venom liquid loading intro.
 * Runs once per browser session (skipped automatically in tests or reduced-motion).
 */
export function IntroSplash() {
  const reduced = useReducedMotion();
  const [show, setShow] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    // Skip in jsdom / automated tests or if already seen in this tab session
    if (navigator.userAgent?.toLowerCase().includes('jsdom')) return false;
    try {
      if (window.sessionStorage.getItem('codenadi_intro_seen') === '1') return false;
    } catch {
      return false;
    }
    return true;
  });

  useEffect(() => {
    if (!show || reduced) {
      setShow(false);
      return;
    }
    try {
      window.sessionStorage.setItem('codenadi_intro_seen', '1');
    } catch {
      // ignore storage errors
    }
    const timer = window.setTimeout(() => setShow(false), DURATIONS.introTotalMs);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        setShow(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [show, reduced]);

  if (reduced) return null;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="venom-intro-overlay"
          role="dialog"
          aria-label="CodeNadi loading intro"
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            y: -24,
            transition: { duration: 0.36, ease: EASE_LIQUID },
          }}
        >
          <div className="venom-intro-inner">
            <motion.div
              className="venom-intro-orb"
              initial={{ scale: 0.65, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.45, ease: EASE_LIQUID }}
            >
              <span className="venom-intro-glyph mono">&lt;/&gt;</span>
            </motion.div>

            <motion.div
              className="venom-intro-brand"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, delay: 0.14 }}
            >
              Code<span className="venom-accent-acid">Nadi</span>
            </motion.div>

            <div className="venom-intro-bar-track">
              <motion.div
                className="venom-intro-bar-fill"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.95, ease: EASE_LIQUID }}
              />
            </div>

            <button
              type="button"
              className="venom-intro-skip"
              onClick={() => setShow(false)}
            >
              Skip intro
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
