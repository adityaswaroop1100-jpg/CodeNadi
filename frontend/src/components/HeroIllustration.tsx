import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { useState } from 'react';

type ActivePillar = 'trace' | 'verify' | 'master';

const IDE_SNIPPETS: Record<
  ActivePillar,
  { file: string; status: string; accent: string; lines: { num: string; text: string; tone: string }[] }
> = {
  trace: {
    file: 'NotesPage.tsx',
    status: 'AST Traced',
    accent: '#00d4ff',
    lines: [
      { num: '14', text: 'onClick={handleSave}', tone: 'c-cyan' },
      { num: '15', text: 'await supabase', tone: 'c-emerald' },
      { num: '16', text: "  .from('notes')", tone: 'c-purple' },
      { num: '17', text: '  .insert(payload)', tone: 'c-emerald' },
    ],
  },
  verify: {
    file: 'playwright.live',
    status: '200 OK · Verified',
    accent: '#c4a1ff',
    lines: [
      { num: '01', text: 'click("Save Note")', tone: 'c-purple' },
      { num: '02', text: 'POST /rest/v1/notes', tone: 'c-cyan' },
      { num: '03', text: 'DOM updated ✓', tone: 'c-emerald' },
      { num: '04', text: 'console errors: 0', tone: 'c-emerald' },
    ],
  },
  master: {
    file: 'viva.graph',
    status: 'Viva Ready',
    accent: '#42ff9e',
    lines: [
      { num: 'Q1', text: 'Save writes to?', tone: 'c-emerald' },
      { num: '✓', text: 'notes (line 16)', tone: 'c-cyan' },
      { num: 'Q2', text: 'RLS enabled?', tone: 'c-purple' },
      { num: '★', text: 'Score: 100%', tone: 'c-emerald' },
    ],
  },
};

export function HeroIllustration() {
  const [active, setActive] = useState<ActivePillar>('trace');
  const [hoveredStage, setHoveredStage] = useState(false);

  const mx = useMotionValue(0);
  const my = useMotionValue(0);

  const springCfg = { stiffness: 170, damping: 22, mass: 0.7 };
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [11, -11]), springCfg);
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-13, 13]), springCfg);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const resetTilt = () => {
    mx.set(0);
    my.set(0);
    setHoveredStage(false);
  };

  const snippet = IDE_SNIPPETS[active];

  return (
    <div
      className="hero-3d-stage hero-3d-stage-cinematic"
      role="img"
      aria-label="Interactive 3D CodeNadi IDE window, stacked glass layers, and Trace Verify Master architecture"
      onMouseMove={handleMove}
      onMouseEnter={() => setHoveredStage(true)}
      onMouseLeave={resetTilt}
    >
      {/* Volumetric aurora + holographic floor + floating glowing motes */}
      <div className="hero-3d-aurora" aria-hidden="true" />
      <div className="hero-3d-holo-floor" aria-hidden="true" />
      <span className="hero-spark-dot sd-1" aria-hidden="true" />
      <span className="hero-spark-dot sd-2" aria-hidden="true" />
      <span className="hero-spark-dot sd-3" aria-hidden="true" />
      <span className="hero-spark-dot sd-4" aria-hidden="true" />

      {/* Curved glowing connector paths + animated travelling light pulses */}
      <svg className="hero-3d-beams" viewBox="0 0 490 256" aria-hidden="true">
        <defs>
          <linearGradient id="beamCyan" x1="0%" y1="50%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#00e676" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#00d4ff" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="beamPurple" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#00d4ff" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#b07cff" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="beamEmerald" x1="0%" y1="50%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00d4ff" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#42ff9e" stopOpacity="1" />
          </linearGradient>
          <filter id="beamGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <path
          id="path-trace"
          d="M 226 100 C 270 100, 274 48, 316 48"
          fill="none"
          stroke="url(#beamCyan)"
          strokeWidth={active === 'trace' ? 2.4 : 1.4}
          opacity={active === 'trace' ? 1 : 0.55}
          filter={active === 'trace' ? 'url(#beamGlow)' : undefined}
          className="svg-flow-line"
        />
        <path
          id="path-verify"
          d="M 234 128 C 276 128, 282 128, 322 128"
          fill="none"
          stroke="url(#beamPurple)"
          strokeWidth={active === 'verify' ? 2.4 : 1.4}
          opacity={active === 'verify' ? 1 : 0.55}
          filter={active === 'verify' ? 'url(#beamGlow)' : undefined}
          className="svg-flow-line"
        />
        <path
          id="path-master"
          d="M 226 158 C 270 158, 274 206, 316 206"
          fill="none"
          stroke="url(#beamEmerald)"
          strokeWidth={active === 'master' ? 2.4 : 1.4}
          opacity={active === 'master' ? 1 : 0.55}
          filter={active === 'master' ? 'url(#beamGlow)' : undefined}
          className="svg-flow-line"
        />

        {/* Animated travelling data packets */}
        <circle r="3.4" fill="#00d4ff" filter="url(#beamGlow)">
          <animateMotion dur="2.6s" repeatCount="indefinite" path="M 226 100 C 270 100, 274 48, 316 48" />
        </circle>
        <circle r="3.4" fill="#c4a1ff" filter="url(#beamGlow)">
          <animateMotion dur="3.1s" repeatCount="indefinite" path="M 234 128 C 276 128, 282 128, 322 128" />
        </circle>
        <circle r="3.4" fill="#42ff9e" filter="url(#beamGlow)">
          <animateMotion dur="2.8s" repeatCount="indefinite" path="M 226 158 C 270 158, 274 206, 316 206" />
        </circle>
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
        {/* Detailed Floating CodeNadi IDE Window with live code trace & laser scanner */}
        <motion.div
          className="hero-ide-card hero-ide-detailed"
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          style={{ borderColor: `${snippet.accent}88` }}
        >
          <div className="hero-ide-bar">
            <span className="ide-dot ide-dot-rose" />
            <span className="ide-dot ide-dot-amber" />
            <span className="ide-dot ide-dot-emerald" />
            <span className="hero-ide-title">{snippet.file}</span>
            <span className="hero-ide-status" style={{ color: snippet.accent }}>
              {snippet.status}
            </span>
          </div>

          <div className="hero-ide-code-wrap">
            {/* Animated Framer Motion scanning laser sweep */}
            <motion.div
              className="hero-ide-scanbeam"
              animate={{ y: [0, 74, 0] }}
              transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
            />
            <AnimatePresence mode="wait">
              <motion.div
                key={active}
                className="hero-ide-code-list"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                {snippet.lines.map((ln) => (
                  <div key={ln.num} className="hero-ide-code-row">
                    <span className="hero-ide-lnum">{ln.num}</span>
                    <span className={`hero-ide-ltxt ${ln.tone}`}>{ln.text}</span>
                  </div>
                ))}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>

        {/* Glowing Orbital Rings */}
        <div className="hero-3d-orbit-ring hero-orbit-left" aria-hidden="true" />
        <div className="hero-3d-orbit hero-orbit-left" aria-hidden="true" />

        {/* 3-Tier Stacked Isometric Glass Slabs (expand smoothly in 3D Z-space on hover!) */}
        <div className={`hero-3d-stack hero-stack-left ${hoveredStage ? 'expanded' : ''}`}>
          <div className={`slab-layer slab-bottom ${active === 'verify' ? 'slab-highlight' : ''}`}>
            <div className="slab-face slab-top slab-top-purple" />
            <div className="slab-face slab-left slab-left-purple" />
            <div className="slab-face slab-right slab-right-purple" />
          </div>

          <div className={`slab-layer slab-middle ${active === 'trace' ? 'slab-highlight' : ''}`}>
            <div className="slab-face slab-top slab-top-lower" />
            <div className="slab-face slab-left slab-left-lower" />
            <div className="slab-face slab-right slab-right-lower" />
          </div>

          <div className={`slab-layer slab-upper ${active === 'master' ? 'slab-highlight' : ''}`}>
            <div className="slab-face slab-top slab-top-upper">
              <span className="slab-code">&lt;/&gt;</span>
            </div>
            <div className="slab-face slab-left slab-left-upper" />
            <div className="slab-face slab-right slab-right-upper" />
          </div>
        </div>

        {/* Interactive Right-Aligned Stacked Satellite Cards */}
        <motion.button
          type="button"
          className={`hero-3d-chip chip-stack-trace ${active === 'trace' ? 'chip-active-cyan' : ''}`}
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          whileHover={{ scale: 1.05, x: -3 }}
          whileTap={{ scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24, delay: 0.1 }}
          onMouseEnter={() => setActive('trace')}
          onClick={() => setActive('trace')}
        >
          <span className="chip-icon chip-icon-cyan">&lt;/&gt;</span>
          <div style={{ textAlign: 'left' }}>
            <div className="chip-title">Trace</div>
            <div className="chip-sub">UI → Function → DB</div>
          </div>
        </motion.button>

        <motion.button
          type="button"
          className={`hero-3d-chip chip-stack-verify ${active === 'verify' ? 'chip-active-purple' : ''}`}
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          whileHover={{ scale: 1.05, x: -3 }}
          whileTap={{ scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24, delay: 0.18 }}
          onMouseEnter={() => setActive('verify')}
          onClick={() => setActive('verify')}
        >
          <span className="chip-icon chip-icon-purple">▶</span>
          <div style={{ textAlign: 'left' }}>
            <div className="chip-title">Verify</div>
            <div className="chip-sub">Live App Tests</div>
          </div>
        </motion.button>

        <motion.button
          type="button"
          className={`hero-3d-chip chip-stack-master ${active === 'master' ? 'chip-active-emerald' : ''}`}
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          whileHover={{ scale: 1.05, x: -3 }}
          whileTap={{ scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24, delay: 0.26 }}
          onMouseEnter={() => setActive('master')}
          onClick={() => setActive('master')}
        >
          <span className="chip-icon chip-icon-emerald">◎</span>
          <div style={{ textAlign: 'left' }}>
            <div className="chip-title">Master</div>
            <div className="chip-sub">Interactive Viva</div>
          </div>
        </motion.button>
      </motion.div>
    </div>
  );
}
