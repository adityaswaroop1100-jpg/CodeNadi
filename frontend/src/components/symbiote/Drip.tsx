import { motion, useInView, useReducedMotion } from 'motion/react';
import { useRef } from 'react';

export interface DripProps {
  /** Horizontal position as percentage along the section edge */
  leftPct: number;
  /** Cycle duration in seconds */
  duration?: number;
  /** Delay before first drop */
  delay?: number;
  /** Fall distance in pixels */
  fallDistance?: number;
  tone?: 'violet' | 'green';
}

/**
 * A single symbiote droplet that swells, stretches, detaches, falls, and splashes.
 * Uses GPU-only transform & opacity, and pauses automatically when off-screen.
 */
export function Drip({
  leftPct,
  duration = 4.6,
  delay = 0,
  fallDistance = 36,
  tone = 'violet',
}: DripProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '40px' });
  const reduced = useReducedMotion();
  const active = inView && !reduced;

  const rim = tone === 'green' ? '#A3FF12' : '#7C3AED';

  return (
    <div
      ref={ref}
      className="symbiote-drip-anchor"
      style={{ left: `${leftPct}%` }}
      aria-hidden="true"
    >
      {/* Swelling & detaching droplet */}
      <motion.span
        className="symbiote-drip-drop"
        style={{
          borderColor: rim,
          boxShadow: `0 0 10px ${rim}66, inset 0 2px 3px rgba(232, 236, 245, 0.55)`,
        }}
        animate={
          active
            ? {
                y: [0, 4, 10, fallDistance, fallDistance + 4],
                scaleX: [0.55, 1.05, 0.72, 0.82, 1.85],
                scaleY: [0.55, 1.1, 1.65, 1.35, 0.25],
                opacity: [0, 1, 1, 0.95, 0],
              }
            : { opacity: 0 }
        }
        transition={{
          duration,
          delay,
          repeat: Infinity,
          times: [0, 0.28, 0.52, 0.84, 1],
          ease: 'easeIn',
        }}
      />
      {/* Splash ring at landing */}
      <motion.span
        className="symbiote-drip-splash"
        style={{
          top: fallDistance + 4,
          borderColor: rim,
        }}
        animate={
          active
            ? {
                scaleX: [0.2, 0.2, 1.6, 2.2],
                scaleY: [0.2, 0.2, 0.5, 0.15],
                opacity: [0, 0, 0.75, 0],
              }
            : { opacity: 0 }
        }
        transition={{
          duration,
          delay,
          repeat: Infinity,
          times: [0, 0.8, 0.92, 1],
          ease: 'easeOut',
        }}
      />
    </div>
  );
}

/** Row of staggered organic symbiote drips along any section edge. */
export function DripEdge({
  tone = 'violet',
  count = 5,
}: {
  tone?: 'violet' | 'green';
  count?: number;
}) {
  const presets = [
    { leftPct: 11, duration: 5.2, delay: 0.4, fallDistance: 30 },
    { leftPct: 29, duration: 6.4, delay: 1.9, fallDistance: 38 },
    { leftPct: 52, duration: 4.8, delay: 0.9, fallDistance: 34 },
    { leftPct: 73, duration: 5.9, delay: 2.6, fallDistance: 28 },
    { leftPct: 89, duration: 6.8, delay: 1.3, fallDistance: 36 },
  ].slice(0, count);

  return (
    <div className="symbiote-drip-edge" aria-hidden="true">
      {presets.map((p, idx) => (
        <Drip
          key={p.leftPct}
          leftPct={p.leftPct}
          duration={p.duration}
          delay={p.delay}
          fallDistance={p.fallDistance}
          tone={idx % 2 === 0 ? tone : tone === 'violet' ? 'green' : 'violet'}
        />
      ))}
    </div>
  );
}
