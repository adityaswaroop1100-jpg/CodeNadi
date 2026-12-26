/**
 * Centralized Motion Configuration — "Midnight Symbiote" (Awwwards-grade restraint).
 * Smooth critically-damped springs (no cheap bounce), 600-900ms reveals, <200ms hover response.
 */

export const MIDNIGHT_COLORS = {
  bg: '#050408',
  surface: '#0F0C17',
  surfaceRaised: '#191426',
  violet: '#8B5CF6',
  magenta: '#E0398B',
  acid: '#B6FF3B',
  text: '#F4F1FA',
  muted: '#A49DB5',
} as const;

// Backwards-compatible alias
export const VENOM_COLORS = {
  bg: MIDNIGHT_COLORS.bg,
  surface: MIDNIGHT_COLORS.surface,
  surfaceGloss: MIDNIGHT_COLORS.surfaceRaised,
  violet: MIDNIGHT_COLORS.violet,
  violetBright: '#A78BFA',
  acid: MIDNIGHT_COLORS.acid,
  acidSoft: '#D1FF7A',
} as const;

export const EASE_VENOM = [0.22, 1, 0.36, 1] as const;
export const EASE_LIQUID = [0.22, 1, 0.36, 1] as const;

// Smooth, critically-damped springs — zero cheap overshoot/bounce
export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 34,
  mass: 0.9,
};

export const SPRING_GENTLE = {
  type: 'spring' as const,
  stiffness: 200,
  damping: 30,
  mass: 1.0,
};

export const SPRING_MAGNETIC = {
  type: 'spring' as const,
  stiffness: 280,
  damping: 28,
  mass: 0.65,
};

export const SPRING_TILT = {
  stiffness: 220,
  damping: 30,
  mass: 0.8,
};

export const SPRING_CURSOR = {
  stiffness: 300,
  damping: 32,
  mass: 0.5,
};

export const SPRING_PROGRESS = {
  stiffness: 160,
  damping: 32,
  restDelta: 0.001,
};

export const DURATIONS = {
  hover: 0.18,
  fast: 0.24,
  base: 0.72,
  slow: 0.88,
  liquidSweep: 0.58,
  introTotalMs: 1150,
} as const;

export const VIEWPORT_ONCE = {
  once: true,
  amount: 0.14,
} as const;

export const revealVariants = {
  hidden: {
    opacity: 0,
    y: 24,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: DURATIONS.base,
      ease: EASE_VENOM,
    },
  },
};

export const staggerContainerVariants = {
  hidden: {},
  visible: {
    transition: {
      delayChildren: 0.06,
      staggerChildren: 0.08,
    },
  },
};

export const wordRevealVariants = {
  hidden: {
    opacity: 0,
    y: 20,
    filter: 'blur(6px)',
  },
  visible: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: {
      duration: 0.68,
      ease: EASE_VENOM,
    },
  },
};

export const liquidCurtainVariants = {
  initial: {
    scaleY: 1,
    originY: 0,
  },
  animate: {
    scaleY: 0,
    originY: 0,
    transition: {
      duration: DURATIONS.liquidSweep,
      ease: EASE_LIQUID,
    },
  },
  exit: {
    scaleY: 1,
    originY: 1,
    transition: {
      duration: 0.36,
      ease: EASE_LIQUID,
    },
  },
};

export const pageContentVariants = {
  initial: { opacity: 0, y: 14 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.64, delay: 0.06, ease: EASE_VENOM },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.22, ease: EASE_VENOM },
  },
};

export function isTouchOrMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return coarse || window.innerWidth < 768;
}
