import {
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { useRef, type CSSProperties, type ReactNode } from 'react';

export type DepthLayer = 'far' | 'mid' | 'near';

const DEPTH_PARALLAX_PX: Record<DepthLayer, number> = {
  far: 8,
  mid: 18,
  near: 32,
};

const DEPTH_SCROLL_PX: Record<DepthLayer, number> = {
  far: 14,
  mid: 24,
  near: 36,
};

export interface FloatingObjectProps {
  children: ReactNode;
  depth: DepthLayer;
  /** Independent X travel in px (8-24) */
  travelX?: number;
  /** Independent Y travel in px (8-24) */
  travelY?: number;
  /** Independent rotation in deg */
  rotateDeg?: number;
  /** Loop duration in seconds (5-11s) */
  duration?: number;
  /** Staggered/random delay so nothing moves in sync */
  delay?: number;
  /** Normalized pointer X (-1..1) from parent stage */
  pointerX?: MotionValue<number>;
  /** Normalized pointer Y (-1..1) from parent stage */
  pointerY?: MotionValue<number>;
  hideOnMobile?: boolean;
  className?: string;
  style?: CSSProperties;
  ariaHidden?: boolean;
}

/**
 * Depth-aware floating object with independent x/y/rotate loop, mouse parallax
 * (8 / 18 / 32px by depth), and scroll parallax. Pauses automatically off-screen.
 */
export function FloatingObject({
  children,
  depth,
  travelX = 10,
  travelY = 14,
  rotateDeg = 2.4,
  duration = 7.2,
  delay = 0,
  pointerX,
  pointerY,
  hideOnMobile = false,
  className = '',
  style,
  ariaHidden,
}: FloatingObjectProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '90px' });
  const reduced = useReducedMotion();

  const fallbackX = useSpring(0, { stiffness: 140, damping: 24 });
  const fallbackY = useSpring(0, { stiffness: 140, damping: 24 });

  const mouseAmp = DEPTH_PARALLAX_PX[depth];
  const rawMx = useTransform(pointerX ?? fallbackX, [-1, 1], [-mouseAmp, mouseAmp]);
  const rawMy = useTransform(pointerY ?? fallbackY, [-1, 1], [-mouseAmp * 0.8, mouseAmp * 0.8]);
  const mx = useSpring(rawMx, { stiffness: 150, damping: 22, mass: 0.65 });
  const my = useSpring(rawMy, { stiffness: 150, damping: 22, mass: 0.65 });

  // Scroll parallax linked to viewport scroll
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const scrollAmp = DEPTH_SCROLL_PX[depth];
  const scrollY = useTransform(scrollYProgress, [0, 1], [scrollAmp, -scrollAmp]);

  const combinedY = useTransform([my, scrollY], ([mVal, sVal]: number[]) => mVal + sVal);
  const active = inView && !reduced;

  return (
    <motion.div
      ref={ref}
      className={`symbiote-float-obj symbiote-depth-${depth} ${hideOnMobile ? 'venom-hide-mobile' : ''} ${className}`}
      style={{
        ...style,
        x: reduced ? 0 : mx,
        y: reduced ? 0 : combinedY,
        willChange: 'transform',
      }}
      aria-hidden={ariaHidden}
    >
      <motion.div
        animate={
          active
            ? {
                x: [-travelX * 0.5, travelX * 0.5, -travelX * 0.35, -travelX * 0.5],
                y: [-travelY * 0.5, travelY * 0.5, -travelY * 0.25, -travelY * 0.5],
                rotate: [-rotateDeg, rotateDeg, -rotateDeg * 0.6, -rotateDeg],
              }
            : { x: 0, y: 0, rotate: 0 }
        }
        transition={
          active
            ? {
                duration,
                delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }
            : { duration: 0.2 }
        }
        style={{ willChange: 'transform' }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
