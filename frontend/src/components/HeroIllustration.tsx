import { useState } from 'react';

export function HeroIllustration() {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-ny * 10).toFixed(2)),
      ry: Number((nx * 12).toFixed(2)),
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  return (
    <div
      className="hero-3d-stage hero-3d-stage-cinematic"
      role="img"
      aria-label="CodeNadi 3D IDE window, stacked glass layers, and Trace Verify Master architecture"
      onMouseMove={handleMove}
      onMouseLeave={resetTilt}
    >
      {/* Volumetric emerald/cyan/violet aurora + holographic floor & floating particles */}
      <div className="hero-3d-aurora" aria-hidden="true" />
      <div className="hero-3d-holo-floor" aria-hidden="true" />
      <span className="hero-spark-dot sd-1" aria-hidden="true" />
      <span className="hero-spark-dot sd-2" aria-hidden="true" />
      <span className="hero-spark-dot sd-3" aria-hidden="true" />
      <span className="hero-spark-dot sd-4" aria-hidden="true" />

      {/* Curved glowing connector paths from 3D stack to satellite chips */}
      <svg className="hero-3d-beams" viewBox="0 0 470 250" aria-hidden="true">
        <defs>
          <linearGradient id="beamCyan" x1="0%" y1="50%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#00e676" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#00d4ff" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="beamPurple" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#00d4ff" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#a855f7" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="beamEmerald" x1="0%" y1="50%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00d4ff" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#42ff9e" stopOpacity="0.95" />
          </linearGradient>
        </defs>
        <path d="M 225 96 C 272 96, 272 48, 314 48" fill="none" stroke="url(#beamCyan)" strokeWidth="1.6" className="svg-flow-line" />
        <path d="M 232 126 C 276 126, 282 126, 326 126" fill="none" stroke="url(#beamPurple)" strokeWidth="1.6" className="svg-flow-line" />
        <path d="M 225 156 C 272 156, 276 202, 318 202" fill="none" stroke="url(#beamEmerald)" strokeWidth="1.6" className="svg-flow-line" />
      </svg>

      {/* 3D Interactive Camera Rig */}
      <div
        className="hero-3d-rig"
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        }}
      >
        {/* Tilted Floating CodeNadi IDE Window Behind the Stack */}
        <div className="hero-ide-card" aria-hidden="true">
          <div className="hero-ide-bar">
            <span className="ide-dot ide-dot-rose" />
            <span className="ide-dot ide-dot-amber" />
            <span className="ide-dot ide-dot-emerald" />
            <span className="hero-ide-title">CodeNadi</span>
          </div>
          <div className="hero-ide-lines">
            <span className="ide-line w-60 c-cyan" />
            <span className="ide-line w-85 c-emerald" />
            <span className="ide-line w-45 c-muted" />
            <span className="ide-line w-75 c-purple" />
            <span className="ide-line w-50 c-cyan" />
            <span className="ide-line w-70 c-muted" />
          </div>
        </div>

        {/* Glowing Orbital Rings */}
        <div className="hero-3d-orbit-ring hero-orbit-left" aria-hidden="true" />
        <div className="hero-3d-orbit hero-orbit-left" aria-hidden="true" />

        {/* 3-Tier Stacked Isometric Glass Slabs (Emerald -> Cyan -> Purple) */}
        <div className="hero-3d-stack hero-stack-left">
          {/* Bottom Violet/Purple Glass Slab */}
          <div className="slab-layer slab-bottom">
            <div className="slab-face slab-top slab-top-purple" />
            <div className="slab-face slab-left slab-left-purple" />
            <div className="slab-face slab-right slab-right-purple" />
          </div>

          {/* Middle Electric Cyan Glass Slab */}
          <div className="slab-layer slab-middle">
            <div className="slab-face slab-top slab-top-lower" />
            <div className="slab-face slab-left slab-left-lower" />
            <div className="slab-face slab-right slab-right-lower" />
          </div>

          {/* Top Luminous Emerald Glass Slab */}
          <div className="slab-layer slab-upper">
            <div className="slab-face slab-top slab-top-upper">
              <span className="slab-code">&lt;/&gt;</span>
            </div>
            <div className="slab-face slab-left slab-left-upper" />
            <div className="slab-face slab-right slab-right-upper" />
          </div>
        </div>

        {/* Right-Aligned Stacked Satellite Cards (matching reference) */}
        <div className="hero-3d-chip chip-stack-trace">
          <span className="chip-icon chip-icon-cyan">&lt;/&gt;</span>
          <div>
            <div className="chip-title">Trace</div>
            <div className="chip-sub">UI → Function → DB</div>
          </div>
        </div>

        <div className="hero-3d-chip chip-stack-verify">
          <span className="chip-icon chip-icon-purple">▶</span>
          <div>
            <div className="chip-title">Verify</div>
            <div className="chip-sub">Live App Tests</div>
          </div>
        </div>

        <div className="hero-3d-chip chip-stack-master">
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
