import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { Suspense, lazy, useState } from 'react';
import { EASE_VENOM, isTouchOrMobile } from '../../motion/config';

const WetObsidianCanvas = lazy(() => import('./WetObsidianCanvas'));

/**
 * Standalone Stage 2 Material Study (?material-study).
 * Isolated from the main app bundle so you can inspect the wet obsidian shader alone.
 */
export function MaterialStudy() {
  const reduced = useReducedMotion();
  const [veins, setVeins] = useState(1.0);
  const [webbing, setWebbing] = useState(1.0);
  const [rim, setRim] = useState(1.05);
  const [webglLost, setWebglLost] = useState(false);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  // Heavy fluid spring with physical weight and follow-through
  const pointerX = useSpring(rawX, { stiffness: 75, damping: 18, mass: 1.25 });
  const pointerY = useSpring(rawY, { stiffness: 75, damping: 18, mass: 1.25 });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced) return;
    rawX.set((e.clientX / window.innerWidth) * 2 - 1);
    rawY.set((e.clientY / window.innerHeight) * 2 - 1);
  };

  const handleLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  const dpr = isTouchOrMobile() ? 0.65 : Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 1.25);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#050408',
        color: '#F4F1FA',
        overflow: 'hidden',
        fontFamily: 'var(--font-sans)',
      }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
    >
      {!webglLost && !reduced ? (
        <Suspense fallback={null}>
          <WetObsidianCanvas
            pointerX={pointerX}
            pointerY={pointerY}
            veins={veins}
            webbing={webbing}
            rim={rim}
            dpr={dpr}
            onContextLost={() => setWebglLost(true)}
          />
        </Suspense>
      ) : (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(circle at 50% 50%, #191426 0%, #050408 65%)',
          }}
        />
      )}

      {/* Museum-minimal top label */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: EASE_VENOM }}
        style={{
          position: 'absolute',
          top: 28,
          left: 32,
          pointerEvents: 'none',
        }}
      >
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', letterSpacing: '0.12em', color: '#A49DB5', textTransform: 'uppercase' }}>
          Stage 02 · Material Study
        </div>
        <h1 style={{ margin: '6px 0 0', fontFamily: 'var(--font-display)', fontSize: 'clamp(1.6rem, 2.8vw, 2.4rem)', fontWeight: 700, letterSpacing: '-0.03em' }}>
          Wet Obsidian
        </h1>
      </motion.div>

      {/* Subtle tuning controls */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.15, ease: EASE_VENOM }}
        style={{
          position: 'absolute',
          bottom: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          flexWrap: 'wrap',
          justifyContent: 'center',
          padding: '10px 18px',
          borderRadius: 999,
          background: 'rgba(15, 12, 23, 0.78)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(139, 92, 246, 0.28)',
          fontFamily: 'var(--font-mono)',
          fontSize: '0.72rem',
        }}
      >
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#A49DB5' }}>
          Veins
          <input type="range" min={0} max={1.4} step={0.05} value={veins} onChange={(e) => setVeins(Number(e.target.value))} />
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#A49DB5' }}>
          Strands
          <input type="range" min={0} max={1} step={0.05} value={webbing} onChange={(e) => setWebbing(Number(e.target.value))} />
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#A49DB5' }}>
          Rim
          <input type="range" min={0.4} max={1.6} step={0.05} value={rim} onChange={(e) => setRim(Number(e.target.value))} />
        </label>
        <a href="/" style={{ color: '#B6FF3B', textDecoration: 'none', fontWeight: 600 }}>
          ← Back to site
        </a>
      </motion.div>
    </div>
  );
}

export default MaterialStudy;
