import { motion } from 'motion/react';

/**
 * Hero centerpiece stage for the unified Venom WebGL shader.
 * Renders the invisible #venom-hero-orb anchor tracked directly by VenomShaderBackground
 * plus the three floating frosted-glass code chips.
 */
export function HeroIllustration() {
  return (
    <div
      className="vl-stage"
      aria-label="Living venom orb with floating code trace and verification chips"
    >
      {/* Anchor element tracked by VenomShaderBackground (renders the spiked liquid orb directly on the WebGL canvas) */}
      <div id="venom-hero-orb" className="vl-orb-anchor" aria-hidden="true" />

      <motion.div
        className="vl-chip vl-glass"
        style={{ right: 0, top: 0 }}
        animate={{ y: [0, -14, 0], rotate: [0, 1.8, 0] }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="ms-chip-dot ms-chip-dot-violet" />
        AST · 0 exec
      </motion.div>

      <motion.div
        className="vl-chip vl-glass"
        style={{ right: 0, top: '48%' }}
        animate={{ y: [0, -16, 0], rotate: [0, -1.6, 0] }}
        transition={{ duration: 7.4, delay: 1.8, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="ms-chip-dot ms-chip-dot-magenta" />
        200 OK · Verified
      </motion.div>

      <motion.div
        className="vl-chip vl-chip-code vl-glass"
        style={{ left: 0, bottom: 0 }}
        animate={{ y: [0, -12, 0], rotate: [0, 1.2, 0] }}
        transition={{ duration: 8.2, delay: 3.1, repeat: Infinity, ease: 'easeInOut' }}
      >
        <div className="vl-chip-head">
          <span className="ms-dot-acid" />
          <span>trace.graph.ts</span>
        </div>
        <div>trace(&apos;Save Note&apos;)</div>
        <div style={{ color: '#b3abc4' }}>→ App.tsx:42 · notes</div>
      </motion.div>
    </div>
  );
}
