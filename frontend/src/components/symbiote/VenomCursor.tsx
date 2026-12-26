import {
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { isTouchOrMobile } from '../../motion/config';

const TRAIL_SPECS = [
  { size: 22, stiffness: 520, damping: 28, mass: 0.35 }, // Head blob
  { size: 18, stiffness: 360, damping: 26, mass: 0.45 }, // Trail 1
  { size: 15, stiffness: 260, damping: 24, mass: 0.55 }, // Trail 2
  { size: 13, stiffness: 195, damping: 22, mass: 0.65 }, // Trail 3
  { size: 11, stiffness: 145, damping: 20, mass: 0.75 }, // Trail 4
  { size: 9, stiffness: 110, damping: 18, mass: 0.85 },  // Trail 5
  { size: 7, stiffness: 82, damping: 16, mass: 0.95 },   // Trail 6
] as const;

/**
 * Symbiote liquid cursor: 1 glossy head blob + 6 trailing blobs with progressively
 * softer springs, stretching along movement velocity via useAnimationFrame + MotionValues.
 * Zero React state updates on mousemove. Disabled on mobile/touch & reduced-motion.
 */
export function VenomCursor() {
  const reduced = useReducedMotion();
  const [enabled, setEnabled] = useState(false);

  const rawX = useMotionValue(-120);
  const rawY = useMotionValue(-120);
  const opacity = useMotionValue(0);

  // Velocity-based stretch & rotation on head blob
  const scaleX = useMotionValue(1);
  const scaleY = useMotionValue(1);
  const rotate = useMotionValue(0);

  const lastPos = useRef({ x: -120, y: -120 });

  // Head + 6 trailing springs (fixed hook count)
  const x0 = useSpring(rawX, TRAIL_SPECS[0]);
  const y0 = useSpring(rawY, TRAIL_SPECS[0]);
  const x1 = useSpring(rawX, TRAIL_SPECS[1]);
  const y1 = useSpring(rawY, TRAIL_SPECS[1]);
  const x2 = useSpring(rawX, TRAIL_SPECS[2]);
  const y2 = useSpring(rawY, TRAIL_SPECS[2]);
  const x3 = useSpring(rawX, TRAIL_SPECS[3]);
  const y3 = useSpring(rawY, TRAIL_SPECS[3]);
  const x4 = useSpring(rawX, TRAIL_SPECS[4]);
  const y4 = useSpring(rawY, TRAIL_SPECS[4]);
  const x5 = useSpring(rawX, TRAIL_SPECS[5]);
  const y5 = useSpring(rawY, TRAIL_SPECS[5]);
  const x6 = useSpring(rawX, TRAIL_SPECS[6]);
  const y6 = useSpring(rawY, TRAIL_SPECS[6]);

  const coords = [
    { x: x0, y: y0, size: TRAIL_SPECS[0].size },
    { x: x1, y: y1, size: TRAIL_SPECS[1].size },
    { x: x2, y: y2, size: TRAIL_SPECS[2].size },
    { x: x3, y: y3, size: TRAIL_SPECS[3].size },
    { x: x4, y: y4, size: TRAIL_SPECS[4].size },
    { x: x5, y: y5, size: TRAIL_SPECS[5].size },
    { x: x6, y: y6, size: TRAIL_SPECS[6].size },
  ];

  useEffect(() => {
    if (reduced || isTouchOrMobile()) {
      setEnabled(false);
      return;
    }
    setEnabled(true);

    const onMove = (e: MouseEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
      opacity.set(1);
    };
    const onLeave = () => opacity.set(0);

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
    };
  }, [reduced, rawX, rawY, opacity]);

  useAnimationFrame(() => {
    if (!enabled || reduced) return;
    const cx = x0.get();
    const cy = y0.get();
    const vx = cx - lastPos.current.x;
    const vy = cy - lastPos.current.y;
    lastPos.current.x = cx;
    lastPos.current.y = cy;

    const speed = Math.min(28, Math.hypot(vx, vy));
    const stretch = 1 + speed * 0.028;
    const squash = Math.max(0.68, 1 - speed * 0.012);
    scaleX.set(stretch);
    scaleY.set(squash);
    if (speed > 0.6) {
      rotate.set((Math.atan2(vy, vx) * 180) / Math.PI);
    }
  });

  if (!enabled || reduced) return null;

  return (
    <motion.div
      className="symbiote-cursor-layer"
      style={{ opacity }}
      aria-hidden="true"
    >
      {coords.map((blob, idx) => (
        <motion.span
          key={idx}
          className={`symbiote-cursor-blob ${idx === 0 ? 'is-head' : ''}`}
          style={{
            width: blob.size,
            height: blob.size,
            marginLeft: -blob.size / 2,
            marginTop: -blob.size / 2,
            x: blob.x,
            y: blob.y,
            scaleX: idx === 0 ? scaleX : 1,
            scaleY: idx === 0 ? scaleY : 1,
            rotate: idx === 0 ? rotate : 0,
          }}
        />
      ))}
    </motion.div>
  );
}
