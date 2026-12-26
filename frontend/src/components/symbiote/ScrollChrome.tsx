// ScrollChrome.tsx
import { useState } from 'react';
import { motion, useScroll, useSpring, useMotionValueEvent } from 'motion/react';

export default function ScrollChrome() {
  const { scrollY, scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 25 });
  const [state, setState] = useState('top');

  useMotionValueEvent(scrollY, 'change', (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    const next = y < 20 ? 'top' : y > prev ? 'down' : y < prev ? 'up' : state;
    document.documentElement.dataset.scroll = next;
    setState(next);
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
        background: 'linear-gradient(90deg,#8b5cf6,#f472b6,#c6ff5e)',
      }}
    />
  );
}
