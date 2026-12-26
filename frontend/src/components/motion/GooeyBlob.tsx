import { motion, useInView, useReducedMotion } from 'motion/react';
import { useRef, type CSSProperties } from 'react';

/**
 * Global hidden SVG filter for organic gooey metaball blending.
 * Render once near the root of the app.
 */
export function GooeySvgFilter() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute', pointerEvents: 'none' }}
      aria-hidden="true"
    >
      <defs>
        <filter id="venom-goo-filter">
          <feGaussianBlur in="SourceGraphic" stdDeviation="12" result="blur" />
          <feColorMatrix
            in="blur"
            mode="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
            result="goo"
          />
          <feBlend in="SourceGraphic" in2="goo" />
        </filter>
      </defs>
    </svg>
  );
}

export interface GooeyBlobProps {
  className?: string;
  style?: CSSProperties;
  tone?: 'violet' | 'acid' | 'dual';
  size?: number;
}

/**
 * Organic liquid blob cluster using GPU-only transform animations.
 * Automatically pauses when scrolled out of view or when prefers-reduced-motion is set.
 */
export function GooeyBlob({
  className = '',
  style,
  tone = 'dual',
  size = 260,
}: GooeyBlobProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '100px' });
  const reduced = useReducedMotion();
  const active = inView && !reduced;

  const primary =
    tone === 'acid'
      ? 'rgba(163, 255, 18, 0.24)'
      : tone === 'violet'
      ? 'rgba(139, 92, 246, 0.30)'
      : 'rgba(139, 92, 246, 0.28)';
  const secondary =
    tone === 'acid'
      ? 'rgba(163, 255, 18, 0.14)'
      : tone === 'violet'
      ? 'rgba(167, 139, 250, 0.18)'
      : 'rgba(163, 255, 18, 0.20)';

  return (
    <div
      ref={ref}
      className={`venom-goo-wrap ${className}`}
      style={{ width: size, height: size, ...style }}
      aria-hidden="true"
    >
      <motion.span
        className="venom-goo-drop"
        style={{
          width: size * 0.62,
          height: size * 0.62,
          background: primary,
        }}
        animate={
          active
            ? {
                x: [0, size * 0.14, -size * 0.08, 0],
                y: [0, -size * 0.1, size * 0.12, 0],
                scale: [1, 1.12, 0.94, 1],
              }
            : { x: 0, y: 0, scale: 1 }
        }
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.span
        className="venom-goo-drop"
        style={{
          width: size * 0.46,
          height: size * 0.46,
          left: '38%',
          top: '34%',
          background: secondary,
        }}
        animate={
          active
            ? {
                x: [0, -size * 0.14, size * 0.1, 0],
                y: [0, size * 0.12, -size * 0.1, 0],
                scale: [1, 0.9, 1.14, 1],
              }
            : { x: 0, y: 0, scale: 1 }
        }
        transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
      />
    </div>
  );
}

/** Organic dripping liquid section divider with subtle violet/acid rim glow. */
export function DripDivider({
  tone = 'violet',
  className = '',
}: {
  tone?: 'violet' | 'acid';
  className?: string;
}) {
  const stroke = tone === 'acid' ? 'rgba(163, 255, 18, 0.42)' : 'rgba(139, 92, 246, 0.48)';
  return (
    <div className={`venom-drip-divider ${className}`} aria-hidden="true">
      <svg viewBox="0 0 1200 34" preserveAspectRatio="none" className="venom-drip-svg">
        <path
          d="M0,4 C120,4 140,26 175,26 C210,26 220,8 280,8 C360,8 390,30 430,30 C465,30 478,6 560,6 C650,6 680,22 725,22 C765,22 785,7 870,7 C950,7 975,28 1020,28 C1060,28 1080,6 1200,6"
          fill="none"
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
