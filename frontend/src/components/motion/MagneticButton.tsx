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

export function MagneticButton({
  children,
  strength = 10,
  className = 'btn',
  type = 'button',
  disabled,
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

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseMove?.(e);
    if (disabled || reduced || isTouchOrMobile() || !ref.current) return;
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
      className={className}
      style={{ ...style, x: reduced ? 0 : x, y: reduced ? 0 : y }}
      whileHover={disabled || reduced ? undefined : { scale: 1.03 }}
      whileTap={disabled || reduced ? undefined : { scale: 0.97 }}
      transition={SPRING_MAGNETIC}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      {...rest}
    >
      {children}
    </motion.button>
  );
}
