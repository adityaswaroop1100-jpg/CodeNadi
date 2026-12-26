import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import type { CSSProperties, ReactNode } from 'react';
import { SPRING_TILT, isTouchOrMobile } from '../../motion/config';

export interface TiltCardProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
  as?: 'button' | 'div';
  maxTilt?: number;
  /** Accent glow tint: 'acid' (#A3FF12) or 'violet' (#8B5CF6) */
  glowTone?: 'acid' | 'violet' | 'dual';
  layoutId?: string;
}

export function TiltCard({
  children,
  className = '',
  style,
  onClick,
  as = 'div',
  maxTilt = 7,
  glowTone = 'dual',
  layoutId,
}: TiltCardProps) {
  const reduced = useReducedMotion();
  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);
  const glareOpacity = useMotionValue(0);

  const smoothX = useSpring(mouseX, SPRING_TILT);
  const smoothY = useSpring(mouseY, SPRING_TILT);
  const smoothGlare = useSpring(glareOpacity, { stiffness: 220, damping: 26 });

  const rotateX = useTransform(smoothY, [0, 1], [maxTilt, -maxTilt]);
  const rotateY = useTransform(smoothX, [0, 1], [-maxTilt, maxTilt]);
  const glareX = useTransform(smoothX, (v) => `${(v * 100).toFixed(1)}%`);
  const glareY = useTransform(smoothY, (v) => `${(v * 100).toFixed(1)}%`);

  const primaryGlow =
    glowTone === 'acid'
      ? 'rgba(163, 255, 18, 0.2)'
      : glowTone === 'violet'
      ? 'rgba(139, 92, 246, 0.24)'
      : 'rgba(139, 92, 246, 0.22)';
  const secondaryGlow =
    glowTone === 'acid'
      ? 'rgba(139, 92, 246, 0.08)'
      : glowTone === 'violet'
      ? 'rgba(163, 255, 18, 0.08)'
      : 'rgba(163, 255, 18, 0.12)';

  const glareBg = useMotionTemplate`radial-gradient(280px circle at ${glareX} ${glareY}, ${primaryGlow}, ${secondaryGlow} 42%, transparent 72%)`;

  const handleMove = (e: React.MouseEvent<HTMLElement>) => {
    if (reduced || isTouchOrMobile()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set((e.clientX - rect.left) / rect.width);
    mouseY.set((e.clientY - rect.top) / rect.height);
    glareOpacity.set(1);
  };

  const handleLeave = () => {
    mouseX.set(0.5);
    mouseY.set(0.5);
    glareOpacity.set(0);
  };

  const motionStyle: CSSProperties & Record<string, unknown> = reduced
    ? { ...style }
    : {
        ...style,
        rotateX,
        rotateY,
        transformPerspective: 920,
        transformStyle: 'preserve-3d',
      };

  const glareLayer = !reduced && (
    <motion.span
      className="tilt-3d-glare"
      aria-hidden="true"
      style={{ background: glareBg, opacity: smoothGlare }}
    />
  );

  if (as === 'button') {
    return (
      <motion.button
        type="button"
        layoutId={layoutId}
        className={`tilt-3d-card venom-tilt-card ${className}`}
        style={motionStyle}
        whileHover={reduced ? undefined : { y: -4, scale: 1.014 }}
        whileTap={reduced ? undefined : { scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 360, damping: 26 }}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        onClick={onClick}
      >
        {glareLayer}
        {children}
      </motion.button>
    );
  }

  return (
    <motion.div
      layoutId={layoutId}
      className={`tilt-3d-card venom-tilt-card ${className}`}
      style={motionStyle}
      whileHover={reduced ? undefined : { y: -3, scale: 1.01 }}
      transition={{ type: 'spring', stiffness: 360, damping: 26 }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onClick={onClick}
    >
      {glareLayer}
      {children}
    </motion.div>
  );
}
