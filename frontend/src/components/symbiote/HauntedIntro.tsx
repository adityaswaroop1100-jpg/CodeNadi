// HauntedIntro.tsx
import { useEffect, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import VenomIntro from './VenomIntro';

// x %, y %, size, delay (s)
const eyes = [
  [50, 42, 190, 0],
  [18, 24, 80, 0.7],
  [80, 20, 100, 0.9],
  [12, 70, 110, 1.1],
  [84, 72, 75, 1.25],
  [33, 82, 55, 1.35],
  [66, 12, 45, 1.45],
  [93, 46, 50, 1.5],
];

export default function HauntedIntro() {
  const [stage, setStage] = useState('wait');
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 90, damping: 14 });
  const y = useSpring(my, { stiffness: 90, damping: 14 });

  useEffect(() => {
    const isJsdom =
      typeof navigator !== 'undefined' && navigator.userAgent?.toLowerCase().includes('jsdom');
    const seen = (() => {
      try {
        return Boolean(sessionStorage.getItem('intro'));
      } catch {
        return false;
      }
    })();
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isJsdom || seen || reduced) {
      setStage('done');
      return;
    }

    setStage('pulse');
    const timers = (
      [
        ['flat', 1800],
        ['eyes', 2600],
        ['shut', 5300],
        ['swallow', 5700],
      ] as const
    ).map(([s, t]) => window.setTimeout(() => setStage(s), t));

    const move = (e: PointerEvent) => {
      mx.set((e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 24);
      my.set((e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 12);
    };
    window.addEventListener('pointermove', move);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('pointermove', move);
    };
  }, [mx, my]);

  if (stage === 'done' || stage === 'wait') return null;
  if (stage === 'swallow') return <VenomIntro />;

  const skip = () => {
    try {
      sessionStorage.setItem('intro', '1');
    } catch {
      // ignore storage errors
    }
    setStage('done');
  };
  const watching = stage === 'eyes' || stage === 'shut';

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 999, background: '#030206', overflow: 'hidden' }}>
      {(stage === 'pulse' || stage === 'flat') && (
        <svg viewBox="0 0 400 100" style={{ position: 'absolute', top: '40%', width: '100%', height: '20%' }}>
          <motion.path
            fill="none"
            strokeWidth="1.5"
            stroke={stage === 'flat' ? '#f472b6' : '#c6ff5e'}
            d={
              stage === 'flat'
                ? 'M0 50H400'
                : 'M0 50H90l8-12 8 34 10-58 10 46 6-10H250l8-12 8 34 10-58 10 46 6-10H400'
            }
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: stage === 'flat' ? 0.3 : 1.7, ease: 'linear' }}
            style={{ filter: 'drop-shadow(0 0 4px currentColor)' }}
          />
        </svg>
      )}

      {watching &&
        eyes.map(([left, top, size, delay], i) => (
          <motion.svg
            key={i}
            width={size}
            height={size / 2}
            viewBox="0 0 100 50"
            style={{
              position: 'absolute',
              left: `${left}%`,
              top: `${top}%`,
              marginLeft: -size / 2,
              filter: 'drop-shadow(0 0 14px #c6ff5e)',
            }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: stage === 'shut' ? 0 : [0, 1, 1, 0.08, 1] }}
            transition={
              stage === 'shut'
                ? { duration: 0.12 }
                : { delay, duration: 1.2, times: [0, 0.2, 0.75, 0.82, 0.9] }
            }
          >
            <path d="M2 25Q50-12 98 25Q50 62 2 25Z" fill="#c6ff5e" />
            <motion.ellipse cx="50" cy="25" rx="5" ry="19" fill="#030206" style={{ x, y }} />
          </motion.svg>
        ))}

      {watching && (
        <motion.p
          initial={{ opacity: 0, letterSpacing: '0em' }}
          animate={{ opacity: [0, 1, 0.2, 1], letterSpacing: '.08em', x: [0, -4, 3, 0] }}
          transition={{ delay: 1.3, duration: 0.8 }}
          style={{
            position: 'absolute',
            bottom: '22%',
            width: '100%',
            textAlign: 'center',
            color: '#f6f3ff',
            font: "500 18px 'JetBrains Mono', monospace",
            textShadow: '3px 0 #f472b6, -3px 0 #8b5cf6',
          }}
        >
          something is reading your code
        </motion.p>
      )}

      <button
        type="button"
        onClick={skip}
        style={{
          position: 'absolute',
          right: 20,
          bottom: 20,
          padding: '8px 20px',
          borderRadius: 99,
          border: '1px solid #8b5cf6',
          background: '#0a0712',
          color: '#f6f3ff',
          cursor: 'pointer',
        }}
      >
        Skip
      </button>
    </div>
  );
}
