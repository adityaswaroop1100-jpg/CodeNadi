import {
  motion,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';

export interface TendrilProps {
  /** Anchor start point in SVG viewBox coordinates (0..400 x 0..340) */
  anchorX: number;
  anchorY: number;
  /** Resting tip position when cursor is idle */
  restTipX: number;
  restTipY: number;
  /** Pointer X/Y in SVG viewBox coordinates (driven by MotionValue, zero React state) */
  cursorX: MotionValue<number>;
  cursorY: MotionValue<number>;
  /** 0..1 pull strength toward cursor */
  pullStrength: MotionValue<number>;
  /** Maximum reach distance toward cursor */
  maxReach?: number;
  tone?: 'violet' | 'green';
  strokeWidth?: number;
}

const TENDRIL_SPRING = { stiffness: 120, damping: 12, mass: 0.7 };

/**
 * Curved SVG symbiote tendril that reaches toward the cursor with spring physics
 * (stiffness 120, damping 12) and snaps back organically on leave.
 * Driven 100% by MotionValues — zero React state updates.
 */
export function Tendril({
  anchorX,
  anchorY,
  restTipX,
  restTipY,
  cursorX,
  cursorY,
  pullStrength,
  maxReach = 92,
  tone = 'violet',
  strokeWidth = 3.2,
}: TendrilProps) {
  const reduced = useReducedMotion();

  const targetTipX = useTransform([cursorX, pullStrength], ([cx, p]: number[]) => {
    const dx = cx - restTipX;
    const dist = Math.hypot(dx, 1);
    const clamped = Math.min(maxReach, dist) * (dx >= 0 ? 1 : -1);
    return restTipX + clamped * p * 0.65;
  });

  const targetTipY = useTransform([cursorY, pullStrength], ([cy, p]: number[]) => {
    const dy = cy - restTipY;
    const dist = Math.hypot(dy, 1);
    const clamped = Math.min(maxReach, dist) * (dy >= 0 ? 1 : -1);
    return restTipY + clamped * p * 0.65;
  });

  const tipX = useSpring(targetTipX, TENDRIL_SPRING);
  const tipY = useSpring(targetTipY, TENDRIL_SPRING);

  const pathD = useTransform([tipX, tipY], ([tx, ty]: number[]) => {
    const midX = (anchorX + tx) * 0.5 + (ty - anchorY) * 0.16;
    const midY = (anchorY + ty) * 0.5 - (tx - anchorX) * 0.14;
    return `M ${anchorX.toFixed(1)} ${anchorY.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
  });

  const rimColor = tone === 'green' ? '#A3FF12' : '#7C3AED';

  if (reduced) {
    const midX = (anchorX + restTipX) * 0.5;
    const midY = (anchorY + restTipY) * 0.5 - 12;
    return (
      <path
        d={`M ${anchorX} ${anchorY} Q ${midX} ${midY} ${restTipX} ${restTipY}`}
        fill="none"
        stroke={rimColor}
        strokeOpacity="0.45"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    );
  }

  return (
    <g>
      {/* Outer rim glow */}
      <motion.path
        d={pathD}
        fill="none"
        stroke={rimColor}
        strokeOpacity="0.46"
        strokeWidth={strokeWidth + 2.4}
        strokeLinecap="round"
      />
      {/* Core symbiote black strand */}
      <motion.path
        d={pathD}
        fill="none"
        stroke="#0B0B10"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      {/* Wet specular highlight */}
      <motion.path
        d={pathD}
        fill="none"
        stroke="#E8ECF5"
        strokeOpacity="0.34"
        strokeWidth={1}
        strokeLinecap="round"
      />
      {/* Glossy tip droplet */}
      <motion.circle
        cx={tipX}
        cy={tipY}
        r={strokeWidth * 0.95}
        fill="#0B0B10"
        stroke={rimColor}
        strokeWidth="1.2"
      />
    </g>
  );
}
