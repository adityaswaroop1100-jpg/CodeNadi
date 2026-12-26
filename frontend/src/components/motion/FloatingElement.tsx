import {
  motion,
  useInView,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { SPRING_GENTLE } from '../../motion/config';

export interface FloatingElementProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Vertical bob amplitude in px */
  amplitude?: number;
  /** Gentle rotation sway in degrees */
  rotateRange?: number;
  /** Cycle duration in seconds */
  duration?: number;
  /** Animation delay in seconds */
  delay?: number;
  /** Parallax depth multiplier (higher = moves more with pointer) */
  depth?: number;
  /** Normalized pointer X MotionValue (-1..1) from parent stage */
  pointerX?: MotionValue<number>;
  /** Normalized pointer Y MotionValue (-1..1) from parent stage */
  pointerY?: MotionValue<number>;
  /** Hide this layer on mobile screens to keep layout crisp & fast */
  hideOnMobile?: boolean;
  /** Optional click handler */
  onClick?: () => void;
  ariaHidden?: boolean;
}

export function FloatingElement({
  children,
  className = '',
  style,
  amplitude = 9,
  rotateRange = 2.2,
  duration = 5.4,
  delay = 0,
  depth = 14,
  pointerX,
  pointerY,
  hideOnMobile = false,
  onClick,
  ariaHidden,
}: FloatingElementProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '80px' });
  const reduced = useReducedMotion();

  const fallbackX = useSpring(0, SPRING_GENTLE);
  const fallbackY = useSpring(0, SPRING_GENTLE);

  const rawX = useTransform(pointerX ?? fallbackX, [-1, 1], [-depth, depth]);
  const rawY = useTransform(pointerY ?? fallbackY, [-1, 1], [-depth * 0.85, depth * 0.85]);
  const parallaxX = useSpring(rawX, { stiffness: 180, damping: 24, mass: 0.7 });
  const parallaxY = useSpring(rawY, { stiffness: 180, damping: 24, mass: 0.7 });

  const shouldAnimate = !reduced && inView;

  return (
    <motion.div
      ref={ref}
      className={`venom-float-layer ${hideOnMobile ? 'venom-hide-mobile' : ''} ${className}`}
      style={{
        ...style,
        x: reduced ? 0 : parallaxX,
        y: reduced ? 0 : parallaxY,
        willChange: 'transform',
      }}
      onClick={onClick}
      aria-hidden={ariaHidden}
    >
      <motion.div
        animate={
          shouldAnimate
            ? {
                y: [-amplitude, amplitude, -amplitude],
                rotate: [-rotateRange, rotateRange, -rotateRange],
              }
            : { y: 0, rotate: 0 }
        }
        transition={
          shouldAnimate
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
