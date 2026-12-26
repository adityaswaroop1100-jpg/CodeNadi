import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { useEffect, useState } from 'react';
import { isTouchOrMobile } from '../../motion/config';

const EDGE_DRIPS = [
  { left: '8%', height: 22, delay: 0.4, duration: 5.8, tone: 'violet' as const },
  { left: '24%', height: 16, delay: 1.9, duration: 6.6, tone: 'magenta' as const },
  { left: '47%', height: 24, delay: 1.1, duration: 5.2, tone: 'violet' as const },
  { left: '72%', height: 18, delay: 2.7, duration: 6.9, tone: 'acid' as const },
  { left: '91%', height: 20, delay: 0.8, duration: 6.1, tone: 'magenta' as const },
];

const MICRO_DROPLETS = [
  { top: '18%', left: '2%', size: 8, duration: 8.4, delay: 0.2, drift: 14 },
  { top: '44%', right: '1.8%', size: 10, duration: 9.6, delay: 1.5, drift: -16 },
  { top: '68%', left: '1.5%', size: 7, duration: 7.8, delay: 2.3, drift: 12 },
  { top: '82%', right: '2.2%', size: 9, duration: 10.2, delay: 0.9, drift: -14 },
];

/**
 * Persistent site-wide ambient symbiote liquid layer.
 * - Lives strictly on the outer viewport edges (pointer-events: none, never covers text).
 * - Breathing top liquid meniscus with slow organic drips.
 * - Scroll-linked vertical tendril progress rails on the left/right edges.
 * - Subtle cursor-reactive side tendril bulge (MotionValues only, zero React state).
 * - Paused/hidden for reduced-motion users; micro-droplets hidden on mobile.
 */
export function AmbientSymbioteFrame() {
  const reduced = useReducedMotion();
  const [desktop, setDesktop] = useState(false);

  const { scrollYProgress } = useScroll();
  const smoothScroll = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 30,
    restDelta: 0.001,
  });

  // Cursor Y tracking for subtle side tendril reach (zero React state updates)
  const rawCursorY = useMotionValue(320);
  const smoothCursorY = useSpring(rawCursorY, { stiffness: 120, damping: 18, mass: 0.8 });
  const rightTendrilY = useTransform(smoothCursorY, (y) => Math.max(40, y - 90));

  useEffect(() => {
    if (reduced || isTouchOrMobile()) {
      setDesktop(false);
      return;
    }
    setDesktop(true);
    const onMove = (e: MouseEvent) => rawCursorY.set(e.clientY);
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, [reduced, rawCursorY]);

  if (reduced) return null;

  return (
    <div className="sym-ambient-frame" aria-hidden="true">
      {/* Top breathing liquid meniscus + edge drips */}
      <div className="sym-ambient-top">
        <motion.div
          className="sym-ambient-meniscus"
          animate={{ scaleY: [1, 1.18, 1] }}
          transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut' }}
        />
        {EDGE_DRIPS.map((drip) => (
          <motion.span
            key={drip.left}
            className={`sym-ambient-drip sym-tone-${drip.tone}`}
            style={{ left: drip.left, height: drip.height }}
            animate={{
              scaleY: [0.4, 1.25, 0.9, 1.5, 0.4],
              opacity: [0.35, 0.85, 0.65, 0.9, 0.35],
            }}
            transition={{
              duration: drip.duration,
              delay: drip.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />
        ))}
      </div>

      {/* Left scroll-following tendril line */}
      <div className="sym-edge-rail sym-edge-rail-left">
        <motion.div
          className="sym-edge-tendril"
          style={{ scaleY: smoothScroll, transformOrigin: 'top center' }}
        />
      </div>

      {/* Right scroll-following tendril line + cursor-reaching bulge (desktop only) */}
      <div className="sym-edge-rail sym-edge-rail-right">
        <motion.div
          className="sym-edge-tendril sym-edge-tendril-right"
          style={{ scaleY: smoothScroll, transformOrigin: 'top center' }}
        />
        {desktop && (
          <motion.span
            className="sym-edge-bulge"
            style={{ y: rightTendrilY }}
          />
        )}
      </div>

      {/* Floating edge micro-droplets (desktop only) */}
      {desktop &&
        MICRO_DROPLETS.map((d, idx) => (
          <motion.span
            key={idx}
            className="sym-micro-droplet"
            style={{
              top: d.top,
              left: d.left,
              right: d.right,
              width: d.size,
              height: d.size,
            }}
            animate={{
              y: [-d.drift, d.drift, -d.drift],
              scale: [0.92, 1.12, 0.92],
              opacity: [0.35, 0.72, 0.35],
            }}
            transition={{
              duration: d.duration,
              delay: d.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />
        ))}
    </div>
  );
}
