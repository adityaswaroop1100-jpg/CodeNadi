import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform } from 'framer-motion';
import type { ReactNode } from 'react';

interface Tilt3DCardProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  as?: 'button' | 'div';
  maxTilt?: number;
}

export function Tilt3DCard({
  children,
  className = '',
  onClick,
  as = 'div',
  maxTilt = 7,
}: Tilt3DCardProps) {
  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);
  const glareOpacity = useMotionValue(0);

  const springCfg = { stiffness: 260, damping: 24, mass: 0.6 };
  const smoothX = useSpring(mouseX, springCfg);
  const smoothY = useSpring(mouseY, springCfg);
  const smoothGlare = useSpring(glareOpacity, { stiffness: 220, damping: 26 });

  const rotateX = useTransform(smoothY, [0, 1], [maxTilt, -maxTilt]);
  const rotateY = useTransform(smoothX, [0, 1], [-maxTilt, maxTilt]);
  const glareX = useTransform(smoothX, (v) => `${(v * 100).toFixed(1)}%`);
  const glareY = useTransform(smoothY, (v) => `${(v * 100).toFixed(1)}%`);
  const glareBg = useMotionTemplate`radial-gradient(280px circle at ${glareX} ${glareY}, rgba(255, 255, 255, 0.16), rgba(0, 230, 118, 0.08) 40%, transparent 72%)`;

  const handleMove = (e: React.MouseEvent<HTMLElement>) => {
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

  const motionStyle = {
    rotateX,
    rotateY,
    transformPerspective: 920,
    transformStyle: 'preserve-3d' as const,
  };

  if (as === 'button') {
    return (
      <motion.button
        type="button"
        className={`tilt-3d-card ${className}`}
        style={motionStyle}
        whileHover={{ y: -4, scale: 1.015 }}
        whileTap={{ scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 360, damping: 26 }}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        onClick={onClick}
      >
        <motion.span
          className="tilt-3d-glare"
          aria-hidden="true"
          style={{ background: glareBg, opacity: smoothGlare }}
        />
        {children}
      </motion.button>
    );
  }

  return (
    <motion.div
      className={`tilt-3d-card ${className}`}
      style={motionStyle}
      whileHover={{ y: -3, scale: 1.01 }}
      transition={{ type: 'spring', stiffness: 360, damping: 26 }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onClick={onClick}
    >
      <motion.span
        className="tilt-3d-glare"
        aria-hidden="true"
        style={{ background: glareBg, opacity: smoothGlare }}
      />
      {children}
    </motion.div>
  );
}

export function IsometricBadge3D({
  variant,
}: {
  variant: 'scans' | 'playground' | 'quizzes' | 'learn' | 'settings';
}) {
  const glyphMap: Record<typeof variant, string> = {
    scans: '</>',
    playground: '▶',
    quizzes: '◎',
    learn: '◈',
    settings: '⛨',
  };

  return (
    <motion.div
      className={`iso3d-badge iso3d-${variant}`}
      aria-hidden="true"
      initial={{ opacity: 0, scale: 0.82, rotate: -6 }}
      animate={{ opacity: 1, scale: 1, rotate: 0 }}
      whileHover={{ scale: 1.08 }}
      transition={{ type: 'spring', stiffness: 280, damping: 22 }}
    >
      <div className="iso3d-glow" />
      <div className="iso3d-ring" />
      <div className="iso3d-stack">
        <div className="iso3d-layer iso3d-l3" />
        <div className="iso3d-layer iso3d-l2" />
        <div className="iso3d-layer iso3d-l1">
          <span className="iso3d-glyph">{glyphMap[variant]}</span>
        </div>
      </div>
    </motion.div>
  );
}

export function Ambient3DOrbs() {
  return (
    <div className="ambient-3d-layer" aria-hidden="true">
      <span className="ambient-orb orb-emerald" />
      <span className="ambient-orb orb-cyan" />
      <span className="ambient-orb orb-purple" />
    </div>
  );
}
