// LiquidDrips.tsx
import { motion, useReducedMotion } from 'motion/react';

const short = 'M0 0C18 0 24 3 25 8C26 16 22 22 30 22C38 22 34 16 35 8C36 3 42 0 60 0Z';
const long = 'M0 0C20 0 28 6 28 18C28 34 20 48 30 48C40 48 32 34 32 18C32 6 40 0 60 0Z';

const drips = [
  { left: '18%', delay: 0, time: 5, scale: 0.8 },
  { left: '47%', delay: 2.2, time: 6.5, scale: 1 },
  { left: '72%', delay: 1, time: 5.8, scale: 0.7 },
];

export default function LiquidDrips() {
  const still = useReducedMotion();

  return (
    <div
      aria-hidden
      style={{
        position: 'fixed',
        top: 3,
        left: 0,
        right: 0,
        pointerEvents: 'none',
        zIndex: 35,
      }}
    >
      <svg width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
          <radialGradient id="ink" cx="40%" cy="30%" r="75%">
            <stop offset="0" stopColor="#6d45c9" />
            <stop offset="0.45" stopColor="#1b0d33" />
            <stop offset="1" stopColor="#07040d" />
          </radialGradient>
        </defs>
      </svg>

      {drips.map((d) => {
        const loop = {
          duration: d.time,
          delay: d.delay,
          repeat: Infinity,
          times: [0, 0.55, 0.7, 1],
        };
        return (
          <svg
            key={d.left}
            width={60 * d.scale}
            height={100 * d.scale}
            viewBox="0 0 60 100"
            style={{
              position: 'absolute',
              left: d.left,
              overflow: 'visible',
              filter: 'drop-shadow(0 0 5px #8b5cf6aa)',
            }}
          >
            <motion.path
              fill="url(#ink)"
              d={short}
              animate={still ? undefined : { d: [short, long, short, short] }}
              transition={loop}
            />
            {!still && (
              <motion.circle
                cx="30"
                r="5"
                fill="url(#ink)"
                stroke="#a78bfa"
                strokeWidth="0.7"
                initial={{ cy: 20, opacity: 0 }}
                animate={{ cy: [20, 43, 92, 92], opacity: [0, 1, 0, 0] }}
                transition={loop}
              />
            )}
          </svg>
        );
      })}
    </div>
  );
}
