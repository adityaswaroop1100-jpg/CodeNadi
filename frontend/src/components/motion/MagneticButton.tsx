import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type HTMLMotionProps,
} from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { SPRING_MAGNETIC, isTouchOrMobile } from '../../motion/config';

export interface MagneticButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  children: ReactNode;
  /** Maximum magnetic pull distance in pixels */
  strength?: number;
}

/**
 * Symbiote Magnetic Button:
 * - Magnetic pull toward pointer (MotionValues, zero React state)
 * - Liquid radial fill expanding from exact cursor entry point (--entry-x / --entry-y)
 * - Elastic squash on press (scaleX 1.04, scaleY 0.92)
 */
export function MagneticButton({
  children,
  strength = 10,
  className = 'btn',
  type = 'button',
  disabled,
  onMouseEnter,
  onMouseMove,
  onMouseLeave,
  style,
  ...rest
}: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, SPRING_MAGNETIC);
  const y = useSpring(rawY, SPRING_MAGNETIC);

  const setEntryPoint = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    ref.current.style.setProperty('--entry-x', `${px.toFixed(1)}%`);
    ref.current.style.setProperty('--entry-y', `${py.toFixed(1)}%`);
  };

  const handleMouseEnter = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseEnter?.(e);
    if (!disabled && !reduced) setEntryPoint(e);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseMove?.(e);
    if (disabled || reduced || isTouchOrMobile() || !ref.current) return;
    setEntryPoint(e);
    const rect = ref.current.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width - 0.5;
    const relY = (e.clientY - rect.top) / rect.height - 0.5;
    rawX.set(relX * strength * 2);
    rawY.set(relY * strength * 2);
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseLeave?.(e);
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      className={`symbiote-liquid-btn ${className}`}
      style={{ ...style, x: reduced ? 0 : x, y: reduced ? 0 : y }}
      whileHover={disabled || reduced ? undefined : { scale: 1.03 }}
      whileTap={disabled || reduced ? undefined : { scaleX: 1.05, scaleY: 0.91 }}
      transition={SPRING_MAGNETIC}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      {...rest}
    >
      <span className="symbiote-btn-liquid-fill" aria-hidden="true" />
      <span className="symbiote-btn-label">{children}</span>
    </motion.button>
  );
}
