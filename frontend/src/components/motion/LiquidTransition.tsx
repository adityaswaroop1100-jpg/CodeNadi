import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { liquidCurtainVariants, pageContentVariants } from '../../motion/config';

export interface LiquidTransitionProps {
  pageKey: string;
  children: ReactNode;
}

/**
 * Page transition wrapper with a black liquid sweep curtain + subtle violet/acid rim.
 * Uses only GPU-composited scaleY and opacity transforms.
 */
export function LiquidTransition({ pageKey, children }: LiquidTransitionProps) {
  const reduced = useReducedMotion();
  const isJsdom =
    typeof navigator !== 'undefined' && navigator.userAgent?.toLowerCase().includes('jsdom');

  if (reduced || isJsdom) {
    return <div key={pageKey}>{children}</div>;
  }

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={pageKey}
        className="venom-page-stage"
        variants={pageContentVariants}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        {/* Black liquid sweep overlay on route/page change */}
        <motion.div
          className="venom-liquid-curtain"
          aria-hidden="true"
          variants={liquidCurtainVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          <svg
            className="venom-liquid-curtain-edge"
            viewBox="0 0 1440 80"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0,0 L1440,0 L1440,28 C1280,76 1120,8 960,44 C800,80 640,14 480,48 C320,82 160,12 0,42 Z"
              fill="#050507"
            />
          </svg>
        </motion.div>

        {children}
      </motion.div>
    </AnimatePresence>
  );
}
