import {
  animate,
  motion,
  useInView,
  useReducedMotion,
  type HTMLMotionProps,
} from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DURATIONS,
  EASE_VENOM,
  VIEWPORT_ONCE,
  revealVariants,
  staggerContainerVariants,
} from '../../motion/config';

export interface RevealProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  style?: CSSProperties;
  /** Set true to animate immediately on mount instead of waiting for scroll */
  immediate?: boolean;
}

export function Reveal({
  children,
  delay = 0,
  y = 20,
  className = '',
  style,
  immediate = false,
  ...rest
}: RevealProps) {
  const reduced = useReducedMotion();

  if (reduced) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  const target = { opacity: 1, y: 0, scale: 1 };
  const initial = { opacity: 0, y, scale: 0.985 };

  return (
    <motion.div
      className={className}
      style={style}
      initial={initial}
      animate={immediate ? target : undefined}
      whileInView={immediate ? undefined : target}
      viewport={immediate ? undefined : VIEWPORT_ONCE}
      transition={{ duration: DURATIONS.base, delay, ease: EASE_VENOM }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function RevealGroup({
  children,
  className = '',
  style,
  immediate = false,
  stagger = 0.06,
  delayChildren = 0.04,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  immediate?: boolean;
  stagger?: number;
  delayChildren?: number;
}) {
  const reduced = useReducedMotion();

  if (reduced) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={className}
      style={style}
      initial="hidden"
      animate={immediate ? 'visible' : undefined}
      whileInView={immediate ? undefined : 'visible'}
      viewport={immediate ? undefined : VIEWPORT_ONCE}
      variants={{
        ...staggerContainerVariants,
        visible: {
          transition: {
            delayChildren,
            staggerChildren: stagger,
          },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function RevealItem({
  children,
  className = '',
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const reduced = useReducedMotion();
  if (reduced) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }
  return (
    <motion.div className={className} style={style} variants={revealVariants}>
      {children}
    </motion.div>
  );
}

export const blurLiquidWordVariants = {
  hidden: {
    opacity: 0,
    y: 18,
    filter: 'blur(8px)',
  },
  visible: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: {
      duration: 0.48,
      ease: EASE_VENOM,
    },
  },
};

/** Word-by-word animated heading reveal emerging from blur & liquid (0.06s stagger). */
export function WordReveal({
  text,
  accentText,
  as = 'h2',
  className = '',
  accentClassName = 'hero-title-accent venom-accent-text',
  style,
  delay = 0.04,
  immediate = true,
}: {
  text: string;
  accentText?: string;
  as?: 'h1' | 'h2' | 'h3';
  className?: string;
  accentClassName?: string;
  style?: CSSProperties;
  delay?: number;
  immediate?: boolean;
}) {
  const reduced = useReducedMotion();
  const baseWords = text.trim().split(/\s+/).filter(Boolean);
  const accentWords = accentText ? accentText.trim().split(/\s+/).filter(Boolean) : [];
  const Tag = as === 'h1' ? motion.h1 : as === 'h3' ? motion.h3 : motion.h2;

  if (reduced) {
    const PlainTag = as;
    return (
      <PlainTag className={className} style={style}>
        {text}
        {accentText ? (
          <>
            {' '}
            <span className={accentClassName}>{accentText}</span>
          </>
        ) : null}
      </PlainTag>
    );
  }

  return (
    <Tag
      className={className}
      style={style}
      initial="hidden"
      animate={immediate ? 'visible' : undefined}
      whileInView={immediate ? undefined : 'visible'}
      viewport={immediate ? undefined : VIEWPORT_ONCE}
      variants={{
        hidden: {},
        visible: {
          transition: {
            delayChildren: delay,
            staggerChildren: 0.06,
          },
        },
      }}
      aria-label={accentText ? `${text} ${accentText}` : text}
    >
      {baseWords.map((word, idx) => (
        <span
          key={`w-${idx}`}
          style={{ display: 'inline-block', overflow: 'visible', verticalAlign: 'bottom', marginRight: '0.26em' }}
          aria-hidden="true"
        >
          <motion.span variants={blurLiquidWordVariants} style={{ display: 'inline-block' }}>
            {word}
          </motion.span>
        </span>
      ))}
      {accentWords.map((word, idx) => (
        <span
          key={`a-${idx}`}
          style={{
            display: 'inline-block',
            overflow: 'visible',
            verticalAlign: 'bottom',
            marginRight: idx < accentWords.length - 1 ? '0.26em' : 0,
          }}
          aria-hidden="true"
        >
          <motion.span
            variants={blurLiquidWordVariants}
            className={accentClassName}
            style={{ display: 'inline-block' }}
          >
            {word}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}

/** GPU-friendly numeric counter that counts up smoothly when scrolled into view. */
export function AnimatedCounter({
  value,
  suffix = '',
  duration = 0.85,
  className = '',
}: {
  value: number;
  suffix?: string;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.2 });
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState<number>(value);

  useEffect(() => {
    const isJsdom =
      typeof navigator !== 'undefined' && navigator.userAgent?.toLowerCase().includes('jsdom');
    if (reduced || !inView || isJsdom) {
      setDisplay(value);
      return;
    }
    const controls = animate(0, value, {
      duration,
      ease: EASE_VENOM,
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [value, inView, reduced, duration]);

  return (
    <span ref={ref} className={className}>
      {display}
      {suffix}
    </span>
  );
}

/** Animated horizontal skill/language proportion bar segment using scaleX (GPU-only). */
export function AnimatedSkillBar({
  percentage,
  color,
  title,
  delay = 0,
}: {
  percentage: number;
  color: string;
  title?: string;
  delay?: number;
}) {
  const reduced = useReducedMotion();
  const widthPct = `${Math.max(percentage, 3)}%`;

  return (
    <motion.div
      title={title}
      style={{
        width: widthPct,
        background: color,
        transformOrigin: 'left center',
      }}
      initial={reduced ? { scaleX: 1 } : { scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={VIEWPORT_ONCE}
      transition={{ duration: 0.65, delay, ease: EASE_VENOM }}
    />
  );
}
