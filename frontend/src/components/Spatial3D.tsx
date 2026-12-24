import { useState, type ReactNode } from 'react';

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
  const [style, setStyle] = useState<React.CSSProperties>({});

  const handleMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rx = ((0.5 - y) * maxTilt * 2).toFixed(2);
    const ry = ((x - 0.5) * maxTilt * 2).toFixed(2);
    setStyle({
      transform: `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px) scale3d(1.012, 1.012, 1.012)`,
      ['--mx' as string]: `${(x * 100).toFixed(1)}%`,
      ['--my' as string]: `${(y * 100).toFixed(1)}%`,
      ['--glare-op' as string]: '1',
    });
  };

  const handleLeave = () => {
    setStyle({
      transform: 'perspective(900px) rotateX(0deg) rotateY(0deg) translateY(0px) scale3d(1, 1, 1)',
      ['--glare-op' as string]: '0',
    });
  };

  if (as === 'button') {
    return (
      <button
        type="button"
        className={`tilt-3d-card ${className}`}
        style={style}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        onClick={onClick}
      >
        <span className="tilt-3d-glare" aria-hidden="true" />
        {children}
      </button>
    );
  }

  return (
    <div
      className={`tilt-3d-card ${className}`}
      style={style}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onClick={onClick}
    >
      <span className="tilt-3d-glare" aria-hidden="true" />
      {children}
    </div>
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
    <div className={`iso3d-badge iso3d-${variant}`} aria-hidden="true">
      <div className="iso3d-glow" />
      <div className="iso3d-ring" />
      <div className="iso3d-stack">
        <div className="iso3d-layer iso3d-l3" />
        <div className="iso3d-layer iso3d-l2" />
        <div className="iso3d-layer iso3d-l1">
          <span className="iso3d-glyph">{glyphMap[variant]}</span>
        </div>
      </div>
    </div>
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
