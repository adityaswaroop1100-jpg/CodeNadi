import { useState } from 'react';

export function HeroIllustration() {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-ny * 12).toFixed(2)),
      ry: Number((nx * 14).toFixed(2)),
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  return (
    <div
      className="hero-3d-stage"
      role="img"
      aria-label="CodeNadi 3D Trace Verify Master architecture visual"
      onMouseMove={handleMove}
      onMouseLeave={resetTilt}
    >
      {/* Volumetric emerald/cyan aurora + particle field */}
      <div className="hero-3d-aurora" aria-hidden="true" />
      <div className="hero-3d-grid" aria-hidden="true" />

      {/* Sweeping connector beams */}
      <svg className="hero-3d-beams" viewBox="0 0 430 240" aria-hidden="true">
        <defs>
          <linearGradient id="beamCyan" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#22c55e" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id="beamPurple" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#a855f7" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id="beamEmerald" x1="100%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#4ade80" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        <path d="M 122 52 L 178 96" fill="none" stroke="url(#beamCyan)" strokeWidth="1.4" className="svg-flow-line" />
        <path d="M 304 58 L 248 98" fill="none" stroke="url(#beamPurple)" strokeWidth="1.4" className="svg-flow-line" />
        <path d="M 304 176 L 246 146" fill="none" stroke="url(#beamEmerald)" strokeWidth="1.4" className="svg-flow-line" />
      </svg>

      {/* 3D Camera Rig */}
      <div
        className="hero-3d-rig"
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        }}
      >
        {/* Glowing Orbital Ring */}
        <div className="hero-3d-orbit-ring" aria-hidden="true" />
        <div className="hero-3d-orbit" aria-hidden="true" />

        {/* Stacked 3D Isometric Glass Slabs */}
        <div className="hero-3d-stack">
          {/* Lower Cyan/Blue Glass Slab */}
          <div className="slab-layer slab-lower">
            <div className="slab-face slab-top slab-top-lower" />
            <div className="slab-face slab-left slab-left-lower" />
            <div className="slab-face slab-right slab-right-lower" />
          </div>

          {/* Upper Emerald/Cyan Glowing Glass Slab */}
          <div className="slab-layer slab-upper">
            <div className="slab-face slab-top slab-top-upper">
              <span className="slab-code">&lt;/&gt;</span>
            </div>
            <div className="slab-face slab-left slab-left-upper" />
            <div className="slab-face slab-right slab-right-upper" />
          </div>
        </div>

        {/* Floating 3D Glass Satellite Cards */}
        <div className="hero-3d-chip chip-trace">
          <span className="chip-icon chip-icon-cyan">&lt;/&gt;</span>
          <div>
            <div className="chip-title">Trace</div>
            <div className="chip-sub">UI → Function → DB</div>
          </div>
        </div>

        <div className="hero-3d-chip chip-verify">
          <span className="chip-icon chip-icon-purple">▶</span>
          <div>
            <div className="chip-title">Verify</div>
            <div className="chip-sub">Live App Tests</div>
          </div>
        </div>

        <div className="hero-3d-chip chip-master">
          <span className="chip-icon chip-icon-emerald">◎</span>
          <div>
            <div className="chip-title">Master</div>
            <div className="chip-sub">Interactive Viva</div>
          </div>
        </div>
      </div>
    </div>
  );
}
