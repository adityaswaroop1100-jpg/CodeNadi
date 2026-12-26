import { useAnimationFrame, useInView, useReducedMotion } from 'motion/react';
import { useId, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { isTouchOrMobile } from '../../motion/config';

function isSafariBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /Safari/i.test(ua) && !/Chrome|Chromium|Android/i.test(ua);
}

export interface GooLayerProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Enable slowly animated feTurbulence + feDisplacementMap organic surface */
  organicSurface?: boolean;
  /** Displacement scale (15-30 recommended on desktop) */
  displacementScale?: number;
}

/**
 * Scoped SVG gooey liquid container.
 * Uses feGaussianBlur (stdDeviation 12) + feColorMatrix ("0 0 0 22 -10") so blobs fuse and tear apart.
 * NEVER place readable text inside GooLayer — keep text in a sibling layer above.
 * Automatically simplifies on mobile/Safari and pauses turbulence when off-screen.
 */
export function GooLayer({
  children,
  className = '',
  style,
  organicSurface = true,
  displacementScale = 20,
}: GooLayerProps) {
  const uid = useId().replace(/:/g, '');
  const filterId = `symbiote-goo-${uid}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const turbRef = useRef<SVGFETurbulenceElement>(null);
  const inView = useInView(containerRef, { margin: '80px' });
  const reduced = useReducedMotion();

  const simplify = useMemo(() => isTouchOrMobile() || isSafariBrowser(), []);
  const useTurbulence = organicSurface && !simplify && !reduced;

  // Slowly animate baseFrequency via useAnimationFrame (zero React state re-renders)
  useAnimationFrame((time) => {
    if (!useTurbulence || !inView || !turbRef.current) return;
    const t = time * 0.00018;
    const fx = (0.012 + Math.sin(t) * 0.003).toFixed(4);
    const fy = (0.016 + Math.cos(t * 0.8) * 0.003).toFixed(4);
    turbRef.current.setAttribute('baseFrequency', `${fx} ${fy}`);
  });

  const stdDev = simplify ? 7 : 12;

  return (
    <div
      ref={containerRef}
      className={`symbiote-goo-layer ${className}`}
      style={{
        ...style,
        filter: reduced ? undefined : `url(#${filterId})`,
      }}
      aria-hidden="true"
    >
      <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }} aria-hidden="true">
        <defs>
          <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation={stdDev} result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
              result="goo"
            />
            {useTurbulence ? (
              <>
                <feTurbulence
                  ref={turbRef}
                  type="fractalNoise"
                  baseFrequency="0.012 0.016"
                  numOctaves={2}
                  seed={7}
                  result="noise"
                />
                <feDisplacementMap
                  in="goo"
                  in2="noise"
                  scale={displacementScale}
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </>
            ) : (
              <feComposite in="SourceGraphic" in2="goo" operator="atop" />
            )}
          </filter>
        </defs>
      </svg>
      {children}
    </div>
  );
}
