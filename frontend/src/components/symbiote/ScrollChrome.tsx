// ScrollChrome.tsx — Zero React re-renders during scroll
import { useRef } from 'react';
import { motion, useScroll, useSpring, useMotionValueEvent } from 'motion/react';

export default function ScrollChrome() {
  const { scrollY, scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 160, damping: 28, restDelta: 0.002 });
  const stateRef = useRef<'top' | 'down' | 'up'>('top');

  useMotionValueEvent(scrollY, 'change', (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    const next: 'top' | 'down' | 'up' =
      y < 20 ? 'top' : y > prev ? 'down' : y < prev ? 'up' : stateRef.current;
    if (next !== stateRef.current) {
      stateRef.current = next;
      document.documentElement.dataset.scroll = next;
    }
  });

  return (
    <motion.div
      aria-hidden
      style={{
        scaleX,
        transformOrigin: 'left',
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 3,
        zIndex: 60,
        pointerEvents: 'none',
        willChange: 'transform',
        background: 'linear-gradient(90deg,#8b5cf6,#f472b6,#c6ff5e)',
      }}
    />
  );
}
