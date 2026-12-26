import { motion, useInView, useReducedMotion } from 'motion/react';
import { useId, useRef, type CSSProperties } from 'react';

/**
 * Matching 4-segment cubic Bezier closed paths (identical command structure M + 4*C + Z)
 * so Framer Motion morphs smoothly at 60fps without snapping.
 */
const BLOB_PATHS = [
  'M104,22 C142,18 182,48 178,94 C174,140 144,178 98,176 C52,174 20,142 22,96 C24,50 66,26 104,22 Z',
  'M114,18 C158,28 186,66 174,110 C162,154 128,184 84,174 C40,164 16,126 26,82 C36,38 70,8 114,18 Z',
  'M92,20 C138,10 176,40 182,86 C188,132 152,174 106,180 C60,186 24,154 18,108 C12,62 46,30 92,20 Z',
  'M108,24 C150,22 180,58 176,102 C172,146 136,180 92,176 C48,172 18,136 24,92 C30,48 66,26 108,24 Z',
  'M104,22 C142,18 182,48 178,94 C174,140 144,178 98,176 C52,174 20,142 22,96 C24,50 66,26 104,22 Z',
];

export interface MorphBlobProps {
  size?: number;
  duration?: number;
  delay?: number;
  rim?: 'violet' | 'green';
  className?: string;
  style?: CSSProperties;
}

/**
 * Wet, glossy symbiote blob with sharp specular highlights (#E8ECF5) and violet/green rim light.
 * Morphs continuously over 6-10s and pauses automatically when off-screen.
 */
export function MorphBlob({
  size = 210,
  duration = 8.4,
  delay = 0,
  rim = 'violet',
  className = '',
  style,
}: MorphBlobProps) {
  const uid = useId().replace(/:/g, '');
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, { margin: '80px' });
  const reduced = useReducedMotion();
  const active = inView && !reduced;

  const rimColor = rim === 'green' ? '#A3FF12' : '#7C3AED';
  const rimSoft = rim === 'green' ? 'rgba(163, 255, 18, 0.45)' : 'rgba(124, 58, 237, 0.52)';

  return (
    <svg
      ref={ref}
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={`symbiote-morph-blob ${className}`}
      style={{ overflow: 'visible', ...style }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`body-${uid}`} cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#1c1c28" />
          <stop offset="48%" stopColor="#0B0B10" />
          <stop offset="86%" stopColor="#050508" />
          <stop offset="100%" stopColor={rimSoft} />
        </radialGradient>
        <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#E8ECF5" stopOpacity="0.72" />
          <stop offset="42%" stopColor={rimColor} stopOpacity="0.88" />
          <stop offset="100%" stopColor={rim === 'green' ? '#7C3AED' : '#A3FF12'} stopOpacity="0.65" />
        </linearGradient>
      </defs>

      {/* Main glossy symbiote body */}
      <motion.path
        d={BLOB_PATHS[0]}
        fill={`url(#body-${uid})`}
        stroke={`url(#rim-${uid})`}
        strokeWidth="2.4"
        animate={active ? { d: BLOB_PATHS } : { d: BLOB_PATHS[0] }}
        transition={{
          duration,
          delay,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Sharp wet specular highlight arc (#E8ECF5) */}
      <motion.path
        d="M54,62 C68,42 98,34 124,42"
        fill="none"
        stroke="#E8ECF5"
        strokeOpacity="0.52"
        strokeWidth="3.2"
        strokeLinecap="round"
        animate={
          active
            ? { opacity: [0.4, 0.72, 0.4], y: [-2, 3, -2] }
            : { opacity: 0.45, y: 0 }
        }
        transition={{ duration: duration * 0.75, delay, repeat: Infinity, ease: 'easeInOut' }}
      />
      <circle cx="136" cy="50" r="3" fill="#E8ECF5" fillOpacity="0.62" />
    </svg>
  );
}
