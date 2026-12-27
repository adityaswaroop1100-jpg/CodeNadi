import { motion } from 'motion/react';
import type { ScanResponse } from '../types';
import { LivingCore } from './symbiote';

interface HeroIllustrationProps {
  repoSlug?: string | null;
  scanning?: boolean;
  stageLabel?: string;
  elapsedSec?: number;
  latestScan?: ScanResponse | null;
}

/**
 * Hero centerpiece stage featuring the 3D raymarched LivingCore
 * with three lightweight floating telemetry chips synchronized with real repo state.
 */
export function HeroIllustration({
  repoSlug = null,
  scanning = false,
  stageLabel = '',
  elapsedSec = 0,
  latestScan = null,
}: HeroIllustrationProps) {
  const sampleFeature =
    latestScan?.features?.find((f) => f.evidence_label !== 'Guess' && f.file_path && f.line_number) ||
    latestScan?.features?.[0] ||
    null;

  const chipHeader = scanning
    ? 'reading.repo'
    : repoSlug
    ? 'target.ready'
    : sampleFeature
    ? 'trace.graph.ts'
    : 'trace.graph.ts';

  const chipLine1 = scanning
    ? stageLabel || 'Scanning repository…'
    : repoSlug
    ? `scan('${repoSlug}')`
    : sampleFeature
    ? `trace('${sampleFeature.ui_label.replace(/\s*\(onClick\)|\s*\(onSubmit\)/gi, '').slice(0, 22)}')`
    : "trace('Save Note')";

  const chipLine2 = scanning
    ? `${elapsedSec.toFixed(1)}s elapsed · static AST`
    : repoSlug
    ? '→ Ready · confirm ownership'
    : sampleFeature
    ? `→ ${sampleFeature.file_path}:${sampleFeature.line_number}`
    : '→ App.tsx:42 · notes';

  const verifiedCount = latestScan?.pulse_verified ?? 0;
  const tracedCount = latestScan?.pulse_traced ?? 0;

  return (
    <div
      className="vl-stage"
      aria-label="3D living liquid core with live repository reading telemetry chips"
    >
      <div className="living-core-wrap" aria-hidden="true">
        <LivingCore />
      </div>

      {/* Top-right chip: Engine guarantee or live scan count */}
      <motion.div
        className="vl-chip vl-glass"
        style={{ right: 0, top: 8, zIndex: 4 }}
        animate={{ y: [0, -10, 0], rotate: [0, 1.4, 0] }}
        transition={{ duration: 6.8, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="ms-chip-dot ms-chip-dot-violet" />
        {tracedCount > 0 ? `${tracedCount} traced · 0 exec` : 'AST · 0 exec'}
      </motion.div>

      {/* Mid-right chip: Verification status */}
      <motion.div
        className="vl-chip vl-glass"
        style={{ right: -4, top: '46%', zIndex: 4 }}
        animate={{ y: [0, -12, 0], rotate: [0, -1.3, 0] }}
        transition={{ duration: 8.1, delay: 1.4, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span
          className={`ms-chip-dot ${scanning ? 'ms-chip-dot-acid-pulse' : 'ms-chip-dot-magenta'}`}
        />
        {scanning
          ? 'Reading live…'
          : verifiedCount > 0
          ? `${verifiedCount} verified · 200 OK`
          : '200 OK · Verified'}
      </motion.div>

      {/* Bottom-left chip: Live repo reader card */}
      <motion.div
        className={`vl-chip vl-chip-code vl-glass ${scanning ? 'vl-chip-active' : ''}`}
        style={{ left: -8, bottom: 4, zIndex: 4 }}
        animate={{ y: [0, -9, 0], rotate: [0, 0.9, 0] }}
        transition={{ duration: 9.4, delay: 2.4, repeat: Infinity, ease: 'easeInOut' }}
      >
        <div className="vl-chip-head">
          <span className={`ms-dot-acid ${scanning ? 'is-pulsing' : ''}`} />
          <span>{chipHeader}</span>
        </div>
        <div className="vl-chip-line1">{chipLine1}</div>
        <div className="vl-chip-line2">{chipLine2}</div>
      </motion.div>
    </div>
  );
}
