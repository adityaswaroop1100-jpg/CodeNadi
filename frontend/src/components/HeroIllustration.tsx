import { useInView, useMotionValue, useReducedMotion, useSpring, useTransform, motion } from 'motion/react';
import { useId, useRef } from 'react';
import { FloatingObject, GooLayer } from './symbiote';

/**
 * Matching 4-segment closed Bezier silhouettes for the sculpted centerpiece form.
 * Slow, meditative 9.5s breathing morph — one signature hero effect per screen.
 */
const CENTERPIECE_PATHS = [
  'M180,34 C244,24 316,74 310,152 C304,230 250,298 172,294 C94,290 36,232 42,154 C48,76 116,44 180,34 Z',
  'M196,28 C268,46 318,108 300,184 C282,260 220,308 148,290 C76,272 32,208 50,132 C68,56 124,10 196,28 Z',
  'M162,32 C232,16 302,68 314,144 C326,220 264,294 188,302 C112,310 46,254 36,178 C26,102 92,48 162,32 Z',
  'M180,34 C244,24 316,74 310,152 C304,230 250,298 172,294 C94,290 36,232 42,154 C48,76 116,44 180,34 Z',
];

export function HeroIllustration() {
  const uid = useId().replace(/:/g, '');
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { margin: '80px' });
  const reduced = useReducedMotion();

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  // Subtle reactive tilt on the central sculpted liquid form
  const smoothX = useSpring(pointerX, { stiffness: 140, damping: 28, mass: 0.9 });
  const smoothY = useSpring(pointerY, { stiffness: 140, damping: 28, mass: 0.9 });
  const orbX = useTransform(smoothX, [-1, 1], [-14, 14]);
  const orbY = useTransform(smoothY, [-1, 1], [-10, 10]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduced || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    pointerX.set(((e.clientX - rect.left) / rect.width) * 2 - 1);
    pointerY.set(((e.clientY - rect.top) / rect.height) * 2 - 1);
  };

  const handleMouseLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const active = inView && !reduced;

  return (
    <div
      ref={stageRef}
      className="ms-hero-stage"
      aria-label="Midnight Symbiote centerpiece with floating code trace and glass chips"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Ambient violet + magenta radial aura (8% accent budget) */}
      <div className="ms-hero-aura" aria-hidden="true" />

      {/* CENTERPIECE: Single sculpted glossy symbiote liquid form */}
      <motion.div
        className="ms-centerpiece-wrap"
        style={{ x: reduced ? 0 : orbX, y: reduced ? 0 : orbY }}
        aria-hidden="true"
      >
        <GooLayer organicSurface displacementScale={18} style={{ width: '100%', height: '100%' }}>
          <svg viewBox="0 0 360 330" className="ms-centerpiece-svg">
            <defs>
              <radialGradient id={`ms-body-${uid}`} cx="36%" cy="28%" r="72%">
                <stop offset="0%" stopColor="#261f3a" />
                <stop offset="44%" stopColor="#0F0C17" />
                <stop offset="82%" stopColor="#050408" />
                <stop offset="100%" stopColor="rgba(139, 92, 246, 0.55)" />
              </radialGradient>
              <linearGradient id={`ms-rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F4F1FA" stopOpacity="0.68" />
                <stop offset="48%" stopColor="#8B5CF6" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#E0398B" stopOpacity="0.72" />
              </linearGradient>
            </defs>

            <motion.path
              d={CENTERPIECE_PATHS[0]}
              fill={`url(#ms-body-${uid})`}
              stroke={`url(#ms-rim-${uid})`}
              strokeWidth="2.2"
              animate={active ? { d: CENTERPIECE_PATHS } : { d: CENTERPIECE_PATHS[0] }}
              transition={{ duration: 9.6, repeat: Infinity, ease: 'easeInOut' }}
            />

            {/* Crisp wet specular highlight */}
            <motion.path
              d="M96,104 C122,66 174,52 216,66"
              fill="none"
              stroke="#F4F1FA"
              strokeOpacity="0.54"
              strokeWidth="3.2"
              strokeLinecap="round"
              animate={active ? { opacity: [0.38, 0.68, 0.38] } : { opacity: 0.45 }}
              transition={{ duration: 6.4, repeat: Infinity, ease: 'easeInOut' }}
            />
            <circle cx="234" cy="78" r="3.2" fill="#B6FF3B" fillOpacity="0.72" />
          </svg>
        </GooLayer>
      </motion.div>

      {/* FLOATING CODE WINDOW (Near depth, slow & unsynchronized) */}
      <FloatingObject
        depth="near"
        travelX={7}
        travelY={9}
        rotateDeg={0.8}
        duration={9.2}
        delay={0.3}
        pointerX={pointerX}
        pointerY={pointerY}
        className="ms-float-code"
      >
        <div className="ms-glass-card">
          <div className="ms-glass-header">
            <span className="ms-dot-acid" />
            <span className="mono">trace.graph.ts</span>
          </div>
          <div className="ms-glass-code mono">
            <div>
              <span className="ms-tok-violet">trace</span>
              <span className="ms-tok-muted">(</span>
              <span className="ms-tok-text">&apos;Save Note&apos;</span>
              <span className="ms-tok-muted">)</span>
            </div>
            <div className="ms-tok-muted">→ App.tsx:42 · notes</div>
          </div>
        </div>
      </FloatingObject>

      {/* FLOATING GLASS CHIP 1 (Mid depth, unsynchronized) */}
      <FloatingObject
        depth="mid"
        travelX={9}
        travelY={8}
        rotateDeg={-1.1}
        duration={10.4}
        delay={1.7}
        pointerX={pointerX}
        pointerY={pointerY}
        className="ms-float-chip-top"
      >
        <div className="ms-glass-chip">
          <span className="ms-chip-dot ms-chip-dot-violet" />
          <span className="mono">AST · 0 exec</span>
        </div>
      </FloatingObject>

      {/* FLOATING GLASS CHIP 2 (Mid depth, staggered vertically to avoid crowding) */}
      <FloatingObject
        depth="mid"
        travelX={8}
        travelY={10}
        rotateDeg={1.0}
        duration={8.6}
        delay={2.8}
        pointerX={pointerX}
        pointerY={pointerY}
        hideOnMobile
        className="ms-float-chip-bottom"
      >
        <div className="ms-glass-chip">
          <span className="ms-chip-dot ms-chip-dot-magenta" />
          <span className="mono">200 OK · Verified</span>
        </div>
      </FloatingObject>
    </div>
  );
}
