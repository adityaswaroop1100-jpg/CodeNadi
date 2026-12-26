/**
 * Centralized Motion Configuration for CodeNadi ("Venom" Dark Kinetic System).
 * All springs, easings, durations, viewport settings, and reusable variants live here.
 */

export const VENOM_COLORS = {
  bg: '#050507',
  surface: '#0b0b10',
  surfaceGloss: '#111119',
  violet: '#8B5CF6',
  violetBright: '#A78BFA',
  acid: '#A3FF12',
  acidSoft: '#C5FF5C',
} as const;

export const EASE_VENOM = [0.22, 1, 0.36, 1] as const;
export const EASE_LIQUID = [0.76, 0, 0.24, 1] as const;

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 30,
  mass: 0.8,
};

export const SPRING_GENTLE = {
  type: 'spring' as const,
  stiffness: 240,
  damping: 26,
  mass: 0.95,
};

export const SPRING_MAGNETIC = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 20,
  mass: 0.55,
};

export const SPRING_TILT = {
  stiffness: 260,
  damping: 24,
  mass: 0.6,
};

export const SPRING_CURSOR = {
  stiffness: 360,
  damping: 28,
  mass: 0.45,
};

export const SPRING_PROGRESS = {
  stiffness: 180,
  damping: 30,
  restDelta: 0.001,
};

export const DURATIONS = {
  fast: 0.22,
  base: 0.38,
  slow: 0.6,
  liquidSweep: 0.52,
  introTotalMs: 1250,
} as const;

export const VIEWPORT_ONCE = {
  once: true,
  amount: 0.12,
} as const;

export const revealVariants = {
  hidden: {
    opacity: 0,
    y: 22,
    scale: 0.985,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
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
      delayChildren: 0.04,
      staggerChildren: 0.06,
    },
  },
};

export const wordRevealVariants = {
  hidden: {
    opacity: 0,
    y: 18,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.42,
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
      duration: 0.34,
      ease: EASE_LIQUID,
    },
  },
};

export const pageContentVariants = {
  initial: { opacity: 0, y: 14 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.36, delay: 0.08, ease: EASE_VENOM },
  },
  exit: {
    opacity: 0,
    y: -10,
    transition: { duration: 0.2, ease: EASE_VENOM },
  },
};

/** Detect coarse pointer / mobile viewport safely (works in jsdom tests too). */
export function isTouchOrMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return coarse || window.innerWidth < 768;
}
