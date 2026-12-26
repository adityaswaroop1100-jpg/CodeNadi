import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { EASE_VENOM } from '../../motion/config';
import { HeroIllustration } from '../HeroIllustration';
import { SymbioteIntro } from './SymbioteIntro';

/**
 * Standalone approval harness for the symbiote intro (open with `?intro-preview`).
 * Renders a replica of the hero underneath, floats its elements in one by one
 * when the intro tears open, and offers a Replay control. Not wired into the app.
 */
export function IntroPreview() {
  const reduced = useReducedMotion();
  const [runId, setRunId] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(false);

  const replay = () => {
    setRevealed(false);
    setDone(false);
    setRunId((n) => n + 1);
  };

  const floatIn = (i: number) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: 28, filter: 'blur(8px)' },
    animate: revealed
      ? { opacity: 1, y: 0, filter: 'blur(0px)' }
      : reduced
      ? { opacity: 0 }
      : { opacity: 0, y: 28, filter: 'blur(8px)' },
    transition: { duration: 0.8, delay: revealed ? 0.12 + i * 0.12 : 0, ease: EASE_VENOM },
  });

  return (
    <div className="sym-preview-page">
      <main className="sym-preview-main">
        <section className="ms-hero-grid" aria-label="Hero preview">
          <div className="ms-hero-copy">
            <motion.div className="ms-eyebrow" {...floatIn(0)}>
              <span className="ms-eyebrow-dot" />
              <span>Static AST · Live Verification · Viva</span>
            </motion.div>
            <motion.h1 className="ms-hero-headline" {...floatIn(1)}>
              Understand every <span className="ms-headline-accent">living line.</span>
            </motion.h1>
            <motion.p className="ms-hero-lead" {...floatIn(2)}>
              Paste any GitHub repository to trace UI actions to exact files and database tables, verify
              live browser flows, and master your project defense.
            </motion.p>
            <motion.div className="ms-hero-cta-row" {...floatIn(3)}>
              <button type="button" className="ms-btn-acid">
                Scan a Repository →
              </button>
              <button type="button" className="ms-link-subtle">
                Try live demo
              </button>
            </motion.div>
          </div>
          <motion.div className="ms-hero-visual" {...floatIn(4)}>
            <HeroIllustration />
          </motion.div>
        </section>
      </main>

      <SymbioteIntro
        key={runId}
        force
        onReveal={() => setRevealed(true)}
        onComplete={() => setDone(true)}
      />

      {done && (
        <motion.div
          className="sym-preview-bar"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE_VENOM }}
        >
          <span className="mono">Intro preview · not yet connected to the site</span>
          <button type="button" className="ms-btn-acid sym-preview-replay" onClick={replay}>
            Replay intro
          </button>
          <a className="ms-link-subtle" href="/">
            Open site
          </a>
        </motion.div>
      )}
    </div>
  );
}

export default IntroPreview;
