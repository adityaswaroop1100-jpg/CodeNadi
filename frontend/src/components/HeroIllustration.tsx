import { useInView, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { Suspense, lazy, useRef, useState } from 'react';
import { isTouchOrMobile } from '../motion/config';
import { FloatingObject } from './symbiote';

const WetObsidianCanvas = lazy(() => import('./material/WetObsidianCanvas'));

export function HeroIllustration() {
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { margin: '80px' });
  const reduced = useReducedMotion();
  const [webglFailed, setWebglFailed] = useState(false);

  const isJsdom =
    typeof navigator !== 'undefined' && navigator.userAgent?.toLowerCase().includes('jsdom');

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  // Heavy fluid spring with physical weight and follow-through
  const smoothX = useSpring(pointerX, { stiffness: 75, damping: 18, mass: 1.25 });
  const smoothY = useSpring(pointerY, { stiffness: 75, damping: 18, mass: 1.25 });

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

  const useWebGL = inView && !reduced && !webglFailed && !isJsdom;
  const dpr = isTouchOrMobile() ? 0.55 : Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 1.0);

  return (
    <div
      ref={stageRef}
      className="ms-hero-stage"
      aria-label="Midnight Symbiote centerpiece with 3D raymarched wet obsidian liquid and floating code trace"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Ambient violet + magenta radial aura (8% accent budget) */}
      <div className="ms-hero-aura" aria-hidden="true" />

      {/* CENTERPIECE: Real 3D Raymarched Wet Obsidian (fallback radial orb on mobile/no-WebGL/reduced-motion) */}
      <div className="ms-centerpiece-wrap" style={{ width: '100%', height: '100%', minHeight: 330, borderRadius: 24, overflow: 'hidden' }} aria-hidden="true">
        {useWebGL ? (
          <Suspense fallback={null}>
            <WetObsidianCanvas
              pointerX={smoothX}
              pointerY={smoothY}
              veins={1.0}
              webbing={0.95}
              rim={1.05}
              dpr={dpr}
              onContextLost={() => setWebglFailed(true)}
            />
          </Suspense>
        ) : (
          <div
            style={{
              position: 'absolute',
              inset: '10%',
              borderRadius: '50%',
              background:
                'radial-gradient(circle at 36% 28%, #261f3a 0%, #0F0C17 48%, #050408 82%)',
              boxShadow:
                '0 0 42px rgba(139, 92, 246, 0.35), inset 0 2px 10px rgba(244, 241, 250, 0.25)',
            }}
          />
        )}
      </div>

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

      {/* FLOATING GLASS CHIP 2 (Mid depth, staggered vertically) */}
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
