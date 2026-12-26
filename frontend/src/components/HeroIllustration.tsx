import { motion, useInView, useMotionValue, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { FloatingElement, GooeyBlob } from './motion';

const TERMINAL_COMMANDS = [
  { cmd: 'codenadi scan github.com/acme/app', out: '✓ 42 UI flows traced · 0 executed' },
  { cmd: 'playwright test --live --verify', out: '✓ 12/12 HTTP 200 · 0 console errors' },
  { cmd: 'viva grade --source=graph-rubric', out: '✓ 9/10 mastery · file:line verified' },
];

export function HeroIllustration() {
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { margin: '80px' });
  const reduced = useReducedMotion();

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  const [cmdIdx, setCmdIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(TERMINAL_COMMANDS[0].cmd.length);

  // Live typing effect that pauses when off-screen or reduced-motion is enabled
  useEffect(() => {
    if (reduced) {
      setTypedLen(TERMINAL_COMMANDS[cmdIdx].cmd.length);
      return;
    }
    if (!inView) return;

    const full = TERMINAL_COMMANDS[cmdIdx].cmd;
    if (typedLen < full.length) {
      const t = window.setTimeout(() => setTypedLen((n) => n + 1), 36);
      return () => window.clearTimeout(t);
    }
    const pause = window.setTimeout(() => {
      setCmdIdx((i) => (i + 1) % TERMINAL_COMMANDS.length);
      setTypedLen(0);
    }, 2600);
    return () => window.clearTimeout(pause);
  }, [cmdIdx, typedLen, inView, reduced]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduced || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerX.set(nx);
    pointerY.set(ny);
  };

  const handleMouseLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const activeCmd = TERMINAL_COMMANDS[cmdIdx];
  const typedText = activeCmd.cmd.slice(0, typedLen);
  const doneTyping = typedLen >= activeCmd.cmd.length;

  return (
    <div
      ref={stageRef}
      className="venom-hero-stage"
      aria-label="Floating developer workspace showing code trace, terminal, git graph, and API response"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Organic gooey metaball backdrop */}
      <GooeyBlob tone="dual" size={260} style={{ top: -40, left: -24 }} />
      <GooeyBlob tone="acid" size={180} style={{ bottom: -50, right: -10 }} />

      {/* Floating decorative developer brackets (hidden on mobile, strictly behind cards) */}
      <FloatingElement
        amplitude={10}
        rotateRange={6}
        duration={6.8}
        depth={22}
        pointerX={pointerX}
        pointerY={pointerY}
        hideOnMobile
        ariaHidden
        className="venom-bracket-glyph"
        style={{ top: 10, right: 16, fontSize: '1.15rem', color: 'rgba(163, 255, 18, 0.34)' }}
      >
        &lt;/&gt;
      </FloatingElement>

      <FloatingElement
        amplitude={8}
        rotateRange={-5}
        duration={7.4}
        delay={0.8}
        depth={20}
        pointerX={pointerX}
        pointerY={pointerY}
        hideOnMobile
        ariaHidden
        className="venom-bracket-glyph"
        style={{ bottom: 10, left: 16, fontSize: '1.1rem', color: 'rgba(139, 92, 246, 0.42)' }}
      >
        {'{ }'}
      </FloatingElement>

      {/* LEFT COLUMN: Code Editor Window + Live Typing Terminal */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, position: 'relative', zIndex: 2 }}>
        <FloatingElement
          amplitude={6}
          rotateRange={1.2}
          duration={5.4}
          depth={10}
          pointerX={pointerX}
          pointerY={pointerY}
        >
          <div className="venom-dev-window">
            <div className="venom-dev-bar">
              <span className="venom-dots">
                <span className="venom-dot" style={{ background: '#ff4d7d' }} />
                <span className="venom-dot" style={{ background: '#f59e0b' }} />
                <span className="venom-dot" style={{ background: '#a3ff12' }} />
              </span>
              <span className="mono" style={{ color: '#c4b5fd' }}>trace.graph.ts</span>
              <span className="mono" style={{ color: '#a3ff12', fontSize: '0.64rem' }}>AST</span>
            </div>
            <div className="venom-code-body">
              <div>
                <span style={{ color: '#8b5cf6' }}>const</span>{' '}
                <span style={{ color: '#f6f7fb' }}>flow</span> ={' '}
                <span style={{ color: '#a3ff12' }}>traceUI</span>(
                <span style={{ color: '#c5ff5c' }}>&apos;Save&apos;</span>);
              </div>
              <div>
                <span style={{ color: '#9ca3b8' }}>// App.tsx:42 → insert(notes)</span>
              </div>
              <div>
                <span style={{ color: '#8b5cf6' }}>expect</span>(flow.table).
                <span style={{ color: '#a3ff12' }}>toBe</span>(
                <span style={{ color: '#c5ff5c' }}>&apos;notes&apos;</span>);
              </div>
            </div>
          </div>
        </FloatingElement>

        <FloatingElement
          amplitude={5}
          rotateRange={-1.1}
          duration={6.2}
          delay={0.4}
          depth={15}
          pointerX={pointerX}
          pointerY={pointerY}
        >
          <div className="venom-terminal-card" aria-live="off">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, color: '#9ca3b8', fontSize: '0.64rem' }}>
              <span style={{ color: '#a3ff12' }}>●</span> terminal · zsh
            </div>
            <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <span style={{ color: '#8b5cf6' }}>$</span> {typedText}
              <span className="venom-cursor-blink" />
            </div>
            <motion.div
              key={cmdIdx}
              initial={{ opacity: 0 }}
              animate={{ opacity: doneTyping ? 1 : 0.35 }}
              transition={{ duration: 0.2 }}
              style={{ marginTop: 3, color: '#a78bfa', fontSize: '0.66rem' }}
            >
              {activeCmd.out}
            </motion.div>
          </div>
        </FloatingElement>
      </div>

      {/* RIGHT COLUMN: API Response Card + Git Branch Graph + Tech Stack Pills */}
      <div className="venom-right-stack">
        <FloatingElement
          amplitude={7}
          rotateRange={1.6}
          duration={5.0}
          delay={0.25}
          depth={16}
          pointerX={pointerX}
          pointerY={pointerY}
        >
          <div className="venom-api-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ color: '#a3ff12', fontWeight: 700 }}>200 OK</span>
              <span style={{ color: '#9ca3b8', fontSize: '0.64rem' }}>POST /api/scans</span>
            </div>
            <div style={{ color: '#e2e8f0', lineHeight: 1.45 }}>
              {'{ '}
              <span style={{ color: '#a78bfa' }}>&quot;traced&quot;</span>: <span style={{ color: '#a3ff12' }}>42</span>,{' '}
              <span style={{ color: '#a78bfa' }}>&quot;verified&quot;</span>: <span style={{ color: '#a3ff12' }}>12</span>
              {' }'}
            </div>
          </div>
        </FloatingElement>

        <FloatingElement
          amplitude={6}
          rotateRange={-1.5}
          duration={5.9}
          delay={0.6}
          depth={14}
          pointerX={pointerX}
          pointerY={pointerY}
          hideOnMobile
        >
          <div className="venom-git-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span className="mono" style={{ fontSize: '0.66rem', color: '#e9d5ff', fontWeight: 600 }}>
                git graph
              </span>
              <span className="mono" style={{ fontSize: '0.62rem', color: '#a3ff12' }}>
                main ← feat/trace
              </span>
            </div>
            <svg viewBox="0 0 180 38" width="100%" height="36" aria-hidden="true">
              <path d="M 14 26 L 166 26" stroke="#8b5cf6" strokeWidth="2.2" fill="none" />
              <path d="M 46 26 C 64 26, 66 10, 88 10 L 122 10 C 138 10, 142 26, 156 26" stroke="#a3ff12" strokeWidth="2" fill="none" />
              <circle cx="18" cy="26" r="4" fill="#8b5cf6" />
              <circle cx="50" cy="26" r="4" fill="#8b5cf6" />
              <circle cx="94" cy="10" r="4" fill="#a3ff12" />
              <circle cx="122" cy="10" r="4" fill="#a3ff12" />
              <circle cx="160" cy="26" r="4.5" fill="#a3ff12" stroke="#050507" strokeWidth="1.5" />
            </svg>
          </div>
        </FloatingElement>

        <FloatingElement
          amplitude={4}
          rotateRange={1}
          duration={6.5}
          delay={0.9}
          depth={12}
          pointerX={pointerX}
          pointerY={pointerY}
        >
          <div className="venom-tech-strip">
            <span className="venom-tech-pill acid">TS</span>
            <span className="venom-tech-pill">React</span>
            <span className="venom-tech-pill">AST</span>
            <span className="venom-tech-pill acid">SQL</span>
            <span className="venom-tech-pill">Playwright</span>
          </div>
        </FloatingElement>
      </div>
    </div>
  );
}
