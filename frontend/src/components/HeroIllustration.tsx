import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';

export function HeroIllustration() {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);

  const springCfg = { stiffness: 180, damping: 22, mass: 0.7 };
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [10, -10]), springCfg);
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-12, 12]), springCfg);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const resetTilt = () => {
    mx.set(0);
    my.set(0);
  };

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

      {/* Spring-Physics 3D Interactive Camera Rig */}
      <motion.div
        className="hero-3d-rig"
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d',
        }}
      >
        {/* Tilted Floating CodeNadi IDE Window Behind the Stack */}
        <motion.div
          className="hero-ide-card"
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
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
        </motion.div>

        {/* Glowing Orbital Rings */}
        <div className="hero-3d-orbit-ring hero-orbit-left" aria-hidden="true" />
        <div className="hero-3d-orbit hero-orbit-left" aria-hidden="true" />

        {/* 3-Tier Stacked Isometric Glass Slabs (Emerald -> Cyan -> Purple) */}
        <div className="hero-3d-stack hero-stack-left">
          <div className="slab-layer slab-bottom">
            <div className="slab-face slab-top slab-top-purple" />
            <div className="slab-face slab-left slab-left-purple" />
            <div className="slab-face slab-right slab-right-purple" />
          </div>

          <div className="slab-layer slab-middle">
            <div className="slab-face slab-top slab-top-lower" />
            <div className="slab-face slab-left slab-left-lower" />
            <div className="slab-face slab-right slab-right-lower" />
          </div>

          <div className="slab-layer slab-upper">
            <div className="slab-face slab-top slab-top-upper">
              <span className="slab-code">&lt;/&gt;</span>
            </div>
            <div className="slab-face slab-left slab-left-upper" />
            <div className="slab-face slab-right slab-right-upper" />
          </div>
        </div>

        {/* Right-Aligned Stacked Satellite Cards with staggered spring reveal */}
        <motion.div
          className="hero-3d-chip chip-stack-trace"
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 280, damping: 24, delay: 0.12 }}
        >
          <span className="chip-icon chip-icon-cyan">&lt;/&gt;</span>
          <div>
            <div className="chip-title">Trace</div>
            <div className="chip-sub">UI → Function → DB</div>
          </div>
        </motion.div>

        <motion.div
          className="hero-3d-chip chip-stack-verify"
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 280, damping: 24, delay: 0.22 }}
        >
          <span className="chip-icon chip-icon-purple">▶</span>
          <div>
            <div className="chip-title">Verify</div>
            <div className="chip-sub">Live App Tests</div>
          </div>
        </motion.div>

        <motion.div
          className="hero-3d-chip chip-stack-master"
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 280, damping: 24, delay: 0.32 }}
        >
          <span className="chip-icon chip-icon-emerald">◎</span>
          <div>
            <div className="chip-title">Master</div>
            <div className="chip-sub">Interactive Viva</div>
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}
