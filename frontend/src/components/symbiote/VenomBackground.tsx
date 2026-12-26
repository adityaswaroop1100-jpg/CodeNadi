import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { useEffect, useState } from 'react';

interface BlobSpec {
  id: string;
  cx: number;
  cy: number;
  r: number;
  dx: number;
  dy: number;
  duration: number;
  delay: number;
  parallax: number;
  mobile: boolean;
  rim: string;
}

// 10 glossy black blobs (5 marked mobile: true for lighter mobile rendering)
const BLOBS: BlobSpec[] = [
  { id: 'b1', cx: 220, cy: 190, r: 118, dx: 130, dy: 90, duration: 9.2, delay: 0.0, parallax: 26, mobile: true, rim: '#8B5CF6' },
  { id: 'b2', cx: 520, cy: 140, r: 96, dx: -110, dy: 120, duration: 11.4, delay: 0.8, parallax: 18, mobile: true, rim: '#E0398B' },
  { id: 'b3', cx: 880, cy: 220, r: 134, dx: 150, dy: 80, duration: 10.6, delay: 1.5, parallax: 30, mobile: true, rim: '#8B5CF6' },
  { id: 'b4', cx: 1220, cy: 180, r: 108, dx: -140, dy: 110, duration: 8.8, delay: 0.4, parallax: 24, mobile: false, rim: '#E0398B' },
  { id: 'b5', cx: 180, cy: 560, r: 112, dx: 120, dy: -110, duration: 12.2, delay: 2.1, parallax: 22, mobile: true, rim: '#8B5CF6' },
  { id: 'b6', cx: 560, cy: 620, r: 142, dx: -160, dy: -85, duration: 13.4, delay: 1.1, parallax: 28, mobile: false, rim: '#E0398B' },
  { id: 'b7', cx: 980, cy: 590, r: 124, dx: 115, dy: -130, duration: 9.8, delay: 2.8, parallax: 32, mobile: true, rim: '#8B5CF6' },
  { id: 'b8', cx: 1320, cy: 640, r: 104, dx: -125, dy: -95, duration: 11.0, delay: 0.6, parallax: 20, mobile: false, rim: '#8B5CF6' },
  { id: 'b9', cx: 740, cy: 400, r: 88, dx: 175, dy: 105, duration: 7.8, delay: 1.9, parallax: 36, mobile: false, rim: '#E0398B' },
  { id: 'b10', cx: 360, cy: 380, r: 78, dx: -95, dy: 145, duration: 8.4, delay: 3.2, parallax: 26, mobile: false, rim: '#8B5CF6' },
];

const DRIPS = [
  { id: 'd1', x: 140, len: 165, duration: 6.4, delay: 0.2, tone: '#8B5CF6' },
  { id: 'd2', x: 420, len: 210, duration: 7.8, delay: 1.8, tone: '#E0398B' },
  { id: 'd3', x: 760, len: 185, duration: 6.9, delay: 0.9, tone: '#8B5CF6' },
  { id: 'd4', x: 1060, len: 230, duration: 8.4, delay: 2.4, tone: '#E0398B' },
  { id: 'd5', x: 1300, len: 155, duration: 7.1, delay: 1.3, tone: '#8B5CF6' },
];

const SPARKS = [
  { id: 's1', x: '16%', y: '24%', size: 5, dy: -70, duration: 7.2, delay: 0.3, acid: true },
  { id: 's2', x: '78%', y: '18%', size: 6, dy: 85, duration: 8.5, delay: 1.1, acid: false },
  { id: 's3', x: '62%', y: '72%', size: 5, dy: -90, duration: 9.1, delay: 2.0, acid: true },
  { id: 's4', x: '32%', y: '80%', size: 4, dy: -65, duration: 6.8, delay: 0.7, acid: true },
  { id: 's5', x: '88%', y: '54%', size: 7, dy: -80, duration: 10.2, delay: 1.6, acid: false },
  { id: 's6', x: '8%', y: '62%', size: 6, dy: 75, duration: 8.9, delay: 2.6, acid: false },
];

/**
 * Pure SVG + Framer Motion ("motion/react") moving venom background.
 * - Zero WebGL.
 * - Fixed full-viewport at z-index: 0, pointer-events: none.
 * - Base color #0B0714 with bright violet (#8B5CF6) & magenta (#E0398B) drifting glows.
 * - 10 glossy black blobs (5 on mobile) merged through an SVG goo filter with violet rims & white highlights.
 * - Curling edge tendrils, falling top drips, and floating droplets with rare acid green (#B6FF3B) sparks.
 * - Starts moving immediately on page load; leans toward window mouse cursor.
 * - Under prefers-reduced-motion, displays the full rich artwork as a still image.
 */
export function VenomBackground() {
  const reduced = useReducedMotion();
  const [isMobile, setIsMobile] = useState(false);

  const rawMx = useMotionValue(0);
  const rawMy = useMotionValue(0);
  const smoothMx = useSpring(rawMx, { stiffness: 65, damping: 20, mass: 1.1 });
  const smoothMy = useSpring(rawMy, { stiffness: 65, damping: 20, mass: 1.1 });

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener('resize', check);

    if (reduced) {
      return () => window.removeEventListener('resize', check);
    }

    const onMove = (e: MouseEvent) => {
      rawMx.set((e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1);
      rawMy.set((e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1);
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('mousemove', onMove);
    };
  }, [reduced, rawMx, rawMy]);

  const activeBlobs = isMobile ? BLOBS.filter((b) => b.mobile) : BLOBS;
  const cursorShiftX = useTransform(smoothMx, [-1, 1], [-28, 28]);
  const cursorShiftY = useTransform(smoothMy, [-1, 1], [-22, 22]);

  return (
    <div className="venom-bg-root" aria-hidden="true">
      {/* LAYER 1: Large drifting violet (#8B5CF6) and magenta (#E0398B) glows */}
      <motion.div
        className="venom-bg-glow venom-bg-glow-violet"
        animate={
          reduced
            ? undefined
            : { x: [-60, 110, -40, -60], y: [-30, 80, -20, -30], scale: [1, 1.18, 0.96, 1] }
        }
        transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="venom-bg-glow venom-bg-glow-magenta"
        animate={
          reduced
            ? undefined
            : { x: [80, -120, 40, 80], y: [40, -90, 20, 40], scale: [1.05, 0.92, 1.16, 1.05] }
        }
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
      />
      <motion.div
        className="venom-bg-glow venom-bg-glow-violet-low"
        animate={
          reduced
            ? undefined
            : { x: [-90, 90, -90], y: [30, -60, 30], scale: [0.95, 1.15, 0.95] }
        }
        transition={{ duration: 13, repeat: Infinity, ease: 'easeInOut', delay: 1.4 }}
      />

      {/* LAYER 2: Glossy black blobs merging through SVG goo filter (with violet rims & white highlights) */}
      <motion.svg
        className="venom-bg-svg"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        style={reduced ? undefined : { x: cursorShiftX, y: cursorShiftY }}
      >
        <defs>
          <filter id="venom-bg-goo" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur in="SourceGraphic" stdDeviation={isMobile ? '8' : '12'} result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="over" />
          </filter>

          <radialGradient id="venom-blob-fill" cx="35%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#2b2042" />
            <stop offset="48%" stopColor="#0e0a19" />
            <stop offset="100%" stopColor="#040208" />
          </radialGradient>

          <linearGradient id="venom-tendril-v" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#E0398B" stopOpacity="0.7" />
          </linearGradient>
        </defs>

        {/* Goo-filtered glossy blob cluster */}
        <g filter="url(#venom-bg-goo)">
          {activeBlobs.map((b) => (
            <motion.g
              key={b.id}
              initial={{ x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 }}
              animate={
                reduced
                  ? undefined
                  : {
                      x: [0, b.dx, -b.dx * 0.6, 0],
                      y: [0, b.dy, -b.dy * 0.55, 0],
                      scaleX: [1, 1.18, 0.88, 1],
                      scaleY: [1, 0.88, 1.16, 1],
                      rotate: [0, 14, -12, 0],
                    }
              }
              transition={{
                duration: b.duration,
                delay: b.delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              style={{ transformOrigin: `${b.cx}px ${b.cy}px` }}
            >
              <circle
                cx={b.cx}
                cy={b.cy}
                r={b.r}
                fill="url(#venom-blob-fill)"
                stroke={b.rim}
                strokeWidth="3.5"
                strokeOpacity="0.92"
              />
              {/* Crisp white wet specular highlight */}
              <path
                d={`M ${b.cx - b.r * 0.52} ${b.cy - b.r * 0.28} Q ${b.cx - b.r * 0.22} ${b.cy - b.r * 0.62} ${b.cx + b.r * 0.26} ${b.cy - b.r * 0.44}`}
                fill="none"
                stroke="#F4F1FA"
                strokeWidth="4.2"
                strokeLinecap="round"
                strokeOpacity="0.58"
              />
            </motion.g>
          ))}
        </g>

        {/* LAYER 3: Curling tendrils reaching in from edges */}
        <g fill="none" strokeLinecap="round">
          <motion.path
            d="M -20 180 C 120 140, 180 260, 290 210"
            stroke="url(#venom-tendril-v)"
            strokeWidth="12"
            animate={
              reduced
                ? undefined
                : {
                    d: [
                      'M -20 180 C 120 140, 180 260, 290 210',
                      'M -20 180 C 160 220, 230 130, 380 230',
                      'M -20 180 C 120 140, 180 260, 290 210',
                    ],
                  }
            }
            transition={{ duration: 8.8, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M 1460 260 C 1320 220, 1240 360, 1120 290"
            stroke="url(#venom-tendril-v)"
            strokeWidth="14"
            animate={
              reduced
                ? undefined
                : {
                    d: [
                      'M 1460 260 C 1320 220, 1240 360, 1120 290',
                      'M 1460 260 C 1280 340, 1190 200, 1040 310',
                      'M 1460 260 C 1320 220, 1240 360, 1120 290',
                    ],
                  }
            }
            transition={{ duration: 10.2, repeat: Infinity, ease: 'easeInOut', delay: 0.7 }}
          />
          <motion.path
            d="M -20 710 C 140 650, 220 780, 340 700"
            stroke="#8B5CF6"
            strokeOpacity="0.82"
            strokeWidth="11"
            animate={
              reduced
                ? undefined
                : {
                    d: [
                      'M -20 710 C 140 650, 220 780, 340 700',
                      'M -20 710 C 180 760, 260 610, 410 720',
                      'M -20 710 C 140 650, 220 780, 340 700',
                    ],
                  }
            }
            transition={{ duration: 9.6, repeat: Infinity, ease: 'easeInOut', delay: 1.4 }}
          />
          <motion.path
            d="M 1460 680 C 1310 740, 1220 600, 1110 690"
            stroke="#E0398B"
            strokeOpacity="0.78"
            strokeWidth="10"
            animate={
              reduced
                ? undefined
                : {
                    d: [
                      'M 1460 680 C 1310 740, 1220 600, 1110 690',
                      'M 1460 680 C 1270 610, 1180 760, 1050 660',
                      'M 1460 680 C 1310 740, 1220 600, 1110 690',
                    ],
                  }
            }
            transition={{ duration: 11.4, repeat: Infinity, ease: 'easeInOut', delay: 2.1 }}
          />
        </g>

        {/* LAYER 4a: Falling drips from the top edge */}
        <g>
          {DRIPS.map((d) => (
            <motion.g
              key={d.id}
              initial={{ y: -20, opacity: 0.9 }}
              animate={
                reduced
                  ? { y: 40, opacity: 0.85 }
                  : {
                      y: [-20, d.len, d.len + 120],
                      scaleY: [0.6, 1.35, 0.7],
                      opacity: [0.85, 1, 0],
                    }
              }
              transition={{
                duration: d.duration,
                delay: d.delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              style={{ transformOrigin: `${d.x}px 0px` }}
            >
              <line x1={d.x} y1={-40} x2={d.x} y2={58} stroke={d.tone} strokeWidth="3.5" strokeOpacity="0.75" />
              <circle cx={d.x} cy={62} r={9} fill="#0e0a19" stroke={d.tone} strokeWidth="2.5" />
              <circle cx={d.x - 3} cy={59} r={2.2} fill="#F4F1FA" fillOpacity="0.7" />
            </motion.g>
          ))}
        </g>
      </motion.svg>

      {/* LAYER 4b: Floating droplets & rare acid green (#B6FF3B) sparks */}
      {SPARKS.map((sp) => (
        <motion.span
          key={sp.id}
          className={`venom-bg-spark ${sp.acid ? 'is-acid' : ''}`}
          style={{
            left: sp.x,
            top: sp.y,
            width: sp.size,
            height: sp.size,
          }}
          animate={
            reduced
              ? undefined
              : {
                  y: [0, sp.dy, 0],
                  scale: [1, 1.45, 0.85, 1],
                  opacity: [0.55, 1, 0.55],
                }
          }
          transition={{
            duration: sp.duration,
            delay: sp.delay,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      ))}
    </div>
  );
}
