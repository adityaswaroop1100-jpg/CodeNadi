import { motion } from 'motion/react';
import { LivingCore } from './symbiote';

/**
 * Hero centerpiece stage featuring the 3D raymarched LivingCore (~140% of the old orb)
 * with the three frosted-glass chips floating above it at independent Framer Motion speeds.
 */
export function HeroIllustration() {
  return (
    <div
      className="vl-stage"
      aria-label="3D living liquid core with floating code trace and verification chips"
    >
      <div className="living-core-wrap" aria-hidden="true">
        <LivingCore />
      </div>

      <motion.div
        className="vl-chip vl-glass"
        style={{ right: 0, top: 8, zIndex: 4 }}
        animate={{ y: [0, -14, 0], rotate: [0, 1.8, 0] }}
        transition={{ duration: 6.4, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="ms-chip-dot ms-chip-dot-violet" />
        AST · 0 exec
      </motion.div>

      <motion.div
        className="vl-chip vl-glass"
        style={{ right: -4, top: '46%', zIndex: 4 }}
        animate={{ y: [0, -16, 0], rotate: [0, -1.6, 0] }}
        transition={{ duration: 7.8, delay: 1.5, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="ms-chip-dot ms-chip-dot-magenta" />
        200 OK · Verified
      </motion.div>

      <motion.div
        className="vl-chip vl-chip-code vl-glass"
        style={{ left: -8, bottom: 4, zIndex: 4 }}
        animate={{ y: [0, -12, 0], rotate: [0, 1.2, 0] }}
        transition={{ duration: 9.1, delay: 2.8, repeat: Infinity, ease: 'easeInOut' }}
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
