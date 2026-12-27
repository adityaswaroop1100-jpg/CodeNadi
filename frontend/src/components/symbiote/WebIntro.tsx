// WebIntro.tsx — Converted verbatim from Web intro.html
import { useEffect, useRef, useState } from 'react';

interface WebNode {
  x: number;
  y: number;
  ox: number;
  oy: number;
  hx: number;
  hy: number;
  r: number;
  a: number;
  fix: boolean;
}

interface WebLink {
  a: WebNode;
  b: WebNode;
  ring: boolean;
  len: number;
  born: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  l: number;
}

type SparkList = Spark[] & { burst?: number };

export default function WebIntro() {
  const [show, setShow] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const finish = () => {
    try {
      sessionStorage.setItem('intro', '1');
    } catch {
      // Ignore storage errors in private browsing
    }
    setShow(false);
  };

  useEffect(() => {
    const isJsdom =
      typeof navigator !== 'undefined' && navigator.userAgent?.toLowerCase().includes('jsdom');
    const seen = (() => {
      try {
        return Boolean(sessionStorage.getItem('intro'));
      } catch {
        return false;
      }
    })();
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isJsdom || seen || reduced) {
      setShow(false);
      return;
    }

    const c = canvasRef.current;
    const g = c?.getContext('2d');
    if (!c || !g) {
      finish();
      return;
    }

    const N = 18;
    const K = 11;
    let px0 = -999;
    let py0 = -999;
    let W = window.innerWidth;
    let H = window.innerHeight;
    let cx = W / 2;
    let cy = H * 0.46;
    let P: WebNode[] = [];
    let L: WebLink[] = [];
    let S: SparkList = [];
    let id = 0;
    let t0 = 0;
    let torn = 0;
    let mx = -999;
    let my = -999;
    let px = -999;
    let py = -999;

    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const ease = (v: number) => 1 - Math.pow(1 - clamp(v), 3);

    const build = () => {
      const k = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      c.width = W * k;
      c.height = H * k;
      g.setTransform(k, 0, 0, k, 0, 0);
      cx = W / 2;
      cy = H * 0.46;
      P = [];
      L = [];
      torn = 0;
      S = [];
      const R = Math.hypot(W, H) * 0.62;
      for (let r = 0; r <= K; r++) {
        for (let i = 0; i < N; i++) {
          const a = (i / N) * 6.283 + Math.sin(i * 7.3) * 0.08;
          const d = R * Math.pow(r / K, 1.35) * (1 + Math.sin(i * 3.1 + r * 5.7) * 0.04) + 6;
          const x = cx + Math.cos(a) * d;
          const y = cy + Math.sin(a) * d;
          P.push({ x, y, ox: x, oy: y, hx: x, hy: y, r, a, fix: r === K });
        }
      }
      const link = (ai: number, bi: number, ring: boolean) => {
        const A = P[ai];
        const B = P[bi];
        L.push({
          a: A,
          b: B,
          ring,
          len: Math.hypot(A.x - B.x, A.y - B.y) * 0.97,
          born: ring ? 0.7 + A.r * 0.1 + (ai % N) * 0.012 : A.r * 0.06,
        });
      };
      for (let r = 0; r <= K; r++) {
        for (let i = 0; i < N; i++) {
          if (r < K) link(r * N + i, (r + 1) * N + i, false);
          if (r > 0 && r < K) link(r * N + i, r * N + ((i + 1) % N), true);
        }
      }
    };

    const M = Array.from({ length: 90 }, () => ({
      x: Math.random(),
      y: Math.random(),
      z: Math.random(),
    }));

    const glowDot = (() => {
      const d = document.createElement('canvas');
      d.width = d.height = 64;
      const q = d.getContext('2d')!;
      const r = q.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, '#fff');
      r.addColorStop(0.12, '#e9ddff');
      r.addColorStop(0.35, 'rgba(139,92,246,.35)');
      r.addColorStop(1, 'rgba(139,92,246,0)');
      q.fillStyle = r;
      q.fillRect(0, 0, 64, 64);
      return d;
    })();

    const dot = (x: number, y: number, r: number) => g.drawImage(glowDot, x - r, y - r, r * 2, r * 2);

    const step = () => {
      for (const p of P) {
        if (p.fix && !torn) continue;
        let vx = (p.x - p.ox) * 0.96;
        let vy = (p.y - p.oy) * 0.96;
        p.ox = p.x;
        p.oy = p.y;
        if (!torn) {
          vx += (p.hx - p.x) * 0.012;
          vy += (p.hy - p.y) * 0.012;
        } else {
          vx += Math.cos(p.a) * 1.5;
          vy += Math.sin(p.a) * 1.5 + 0.25;
        }
        p.x += vx;
        p.y += vy;
        const dx = p.x - mx;
        const dy = p.y - my;
        const d = Math.hypot(dx, dy);
        if (d < 70) {
          p.x += (mx - px) * 0.35 * (1 - d / 70);
          p.y += (my - py) * 0.35 * (1 - d / 70);
        }
      }
      for (let n = 0; n < 2; n++) {
        for (const l of L) {
          if (torn) continue;
          const dx = l.b.x - l.a.x;
          const dy = l.b.y - l.a.y;
          const d = Math.hypot(dx, dy) || 1;
          const f = ((d - l.len) / d) * 0.25;
          if (!l.a.fix) {
            l.a.x += dx * f;
            l.a.y += dy * f;
          }
          if (!l.b.fix) {
            l.b.x -= dx * f;
            l.b.y -= dy * f;
          }
        }
      }
      px = mx;
      py = my;
    };

    const spider = (x: number, y: number, s: number, t: number) => {
      g.save();
      g.translate(x, y);
      g.lineCap = g.lineJoin = 'round';
      const halo = g.createRadialGradient(0, 0, 0, 0, 0, s * 3);
      halo.addColorStop(0, 'rgba(139,92,246,.45)');
      halo.addColorStop(1, 'rgba(139,92,246,0)');
      g.fillStyle = halo;
      g.fillRect(-s * 3, -s * 3, s * 6, s * 6);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const w = Math.sin(t * 6 + i * 1.7 + side) * s * 0.07;
          const J = [
            [side * s * 0.22, s * (i * 0.13 - 0.2)],
            [side * s * (1.15 + (i % 3 ? 0.28 : 0)), s * (-1.05 + i * 0.55) + w],
            [side * s * (1.65 + (i % 3 ? 0.3 : 0)), s * (-1.2 + i * 0.85) + w],
            [side * s * (1.8 + (i % 3 ? 0.4 : 0)), s * (-1.65 + i * 1.2) + w * 2.5],
          ];
          for (let j = 0; j < 3; j++) {
            for (const [wd, col, o] of [
              [0.21 - j * 0.055, '#8b5cf6', 0],
              [0.16 - j * 0.05, '#07030d', 0],
              [0.035, 'rgba(233,221,255,.7)', -0.035],
            ] as const) {
              g.strokeStyle = col;
              g.lineWidth = Math.max(0.6, s * wd);
              g.beginPath();
              g.moveTo(J[j][0], J[j][1] + o * s);
              g.lineTo(J[j + 1][0], J[j + 1][1] + o * s);
              g.stroke();
            }
          }
          g.fillStyle = '#a78bfa';
          for (const q of [J[1], J[2]]) {
            g.beginPath();
            g.arc(q[0], q[1], s * 0.045, 0, 6.283);
            g.fill();
          }
        }
      }
      for (const [ox, oy, rx, ry] of [
        [0, -0.62, 0.62, 0.78],
        [0, 0.3, 0.38, 0.42],
      ] as const) {
        const gr = g.createRadialGradient(
          (ox - rx * 0.35) * s,
          (oy - ry * 0.4) * s,
          1,
          ox * s,
          oy * s,
          ry * s * 1.1,
        );
        gr.addColorStop(0, '#d9ccff');
        gr.addColorStop(0.18, '#4b2a8a');
        gr.addColorStop(0.6, '#0a0514');
        gr.addColorStop(1, '#e0398b');
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(ox * s, oy * s, rx * s, ry * s, 0, 0, 6.283);
        g.fill();
      }
      const beat2 = Math.pow(Math.max(0, Math.sin(t * 5.2)), 6);
      g.strokeStyle = `rgba(198,255,94,${0.25 + 0.6 * beat2})`;
      g.lineWidth = s * 0.035;
      for (const e of [-1, 1]) {
        for (let v = 0; v < 3; v++) {
          g.beginPath();
          g.moveTo(0, -s * (0.3 + v * 0.28));
          g.quadraticCurveTo(
            e * s * 0.3,
            -s * (0.45 + v * 0.28),
            e * s * (0.5 - v * 0.08),
            -s * (0.3 + v * 0.32),
          );
          g.stroke();
        }
      }
      g.fillStyle = 'rgba(255,255,255,.75)';
      g.beginPath();
      g.ellipse(-s * 0.25, -s * 0.98, s * 0.11, s * 0.2, 0.6, 0, 6.283);
      g.fill();
      g.fillStyle = '#c6ff5e';
      g.shadowColor = '#c6ff5e';
      g.shadowBlur = 14;
      for (const [ex, ey, er] of [
        [0.13, 0.54, 0.07],
        [0.27, 0.42, 0.04],
        [0.08, 0.4, 0.035],
      ] as const) {
        for (const e of [-1, 1]) {
          g.beginPath();
          g.arc(e * s * ex, s * ey, s * er, 0, 6.283);
          g.fill();
        }
      }
      g.restore();
    };

    const frame = (now: number) => {
      t0 = t0 || now;
      const t = (now - t0) / 1000;
      if (!torn && t > 5.4) {
        torn = t;
        for (const p of P) {
          const k = Math.random() * 14 + 10;
          p.ox = p.x - Math.cos(p.a) * k;
          p.oy = p.y - Math.sin(p.a) * k;
        }
      }
      step();
      const out = torn ? t - torn : 0;
      if (out > 1.2) {
        finish();
        return;
      }
      g.clearRect(0, 0, W, H);
      g.globalAlpha = 1 - ease(out / 0.8);
      const bg = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.7);
      bg.addColorStop(0, '#1c0d38');
      bg.addColorStop(1, '#030206');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1 - clamp((out - 0.6) / 0.6);
      g.lineCap = 'round';
      g.globalCompositeOperation = 'lighter';
      const base = g.globalAlpha;
      for (const m of M) {
        const x = ((m.x * W + t * (4 + m.z * 16)) % W) - (mx > 0 ? (mx - cx) * m.z * 0.04 : 0);
        const y = (m.y * H - t * (3 + m.z * 9) + H) % H;
        g.globalAlpha = base * (0.15 + m.z * 0.45);
        dot(x, y, 2 + m.z * m.z * 9);
      }
      g.globalAlpha = base;
      g.globalCompositeOperation = 'source-over';
      const beat = t % 1.2;
      const wave = beat * Math.max(W, H) * 0.8;
      for (const l of L) {
        const q = ease((t - l.born) / 0.45);
        if (!q) continue;
        const ex = l.a.x + (l.b.x - l.a.x) * q;
        const ey = l.a.y + (l.b.y - l.a.y) * q;
        const d = Math.hypot((l.a.x + ex) / 2 - cx, (l.a.y + ey) / 2 - cy);
        const hot = Math.exp(-Math.pow((d - wave) / 45, 2)) * (1 - beat / 1.2);
        g.beginPath();
        g.moveTo(l.a.x, l.a.y);
        if (l.ring) {
          g.quadraticCurveTo(
            ((l.a.x + ex) / 2) * 0.965 + cx * 0.035,
            ((l.a.y + ey) / 2) * 0.965 + cy * 0.035,
            ex,
            ey,
          );
        } else {
          g.lineTo(ex, ey);
        }
        g.strokeStyle = 'rgba(139,92,246,.22)';
        g.lineWidth = l.ring ? 4 : 7;
        g.stroke();
        g.strokeStyle =
          hot > 0.25
            ? `rgba(198,255,94,${hot})`
            : `hsla(${258 + Math.min(75, d / 6)},95%,82%,.65)`;
        g.lineWidth = l.ring ? 0.8 : 1.4;
        g.stroke();
      }
      g.globalCompositeOperation = 'lighter';
      P.forEach((p, i) => {
        if (i % 5 === 3 && t > 0.7 + p.r * 0.1) dot(p.x, p.y, 5 + (i % 4) * 2 + Math.sin(t * 3 + i) * 2);
      });
      if (mx > 0 && Math.hypot(mx - px0, my - py0) > 6 && !torn) {
        S.push({ x: mx, y: my, vx: Math.random() * 2 - 1, vy: Math.random() * 2 - 1, l: 1 });
      }
      px0 = mx;
      py0 = my;
      if (torn && !S.burst) {
        S.burst = 1;
        for (let i = 0; i < 140; i++) {
          const a = Math.random() * 6.283;
          const v = 3 + Math.random() * 17;
          S.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1 });
        }
      }
      for (const q of S) {
        q.x += q.vx;
        q.y += q.vy;
        q.vy += 0.08;
        q.l -= 0.022;
        if (q.l > 0) dot(q.x, q.y, q.l * 8);
      }
      for (let i = S.length - 1; i >= 0; i--) {
        if (S[i].l <= 0) S.splice(i, 1);
      }
      const land = t - 3.5;
      if (land > 0 && land < 0.9) {
        g.strokeStyle = `rgba(198,255,94,${0.8 * (1 - land / 0.9)})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(cx, cy, 20 + land * 420, 0, 6.283);
        g.stroke();
      }
      if (torn && out < 0.35) {
        g.fillStyle = `rgba(190,150,255,${0.55 * (1 - out / 0.35)})`;
        g.fillRect(0, 0, W, H);
      }
      g.globalCompositeOperation = 'source-over';
      const word = ease((t - 3.6) / 0.8) * (1 - clamp(out / 0.4));
      if (word > 0) {
        g.save();
        g.globalAlpha = word;
        g.textAlign = 'center';
        g.font = `800 ${Math.min(72, W * 0.11)}px "Bricolage Grotesque",system-ui,sans-serif`;
        g.shadowColor = '#8b5cf6';
        g.shadowBlur = 30;
        g.fillStyle = '#f6f3ff';
        g.fillText('CodeNadi', cx, H * 0.82 + (1 - word) * 24);
        g.restore();
      }
      const drop = ease((t - 2.1) / 1.4);
      const bounce = Math.sin(t * 4) * 6 * drop;
      const s = Math.min(W, H) * 0.075 * (1 + Math.pow(clamp((t - 4.7) / 0.7), 3) * 0.5);
      const sy = -s * 3 + (cy + s * 3) * drop + bounce;
      const sx =
        cx + Math.sin(t * 1.8) * 14 * (1 - clamp(t - 3.5)) + (mx > 0 ? (mx - cx) * 0.03 : 0);
      if (t > 2.1) {
        g.strokeStyle = '#e9ddff99';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(cx, 0);
        g.lineTo(sx, sy - s * 1.3);
        g.stroke();
        spider(sx, sy + out * out * H, s, t);
      }
      g.globalAlpha = 1;
      id = requestAnimationFrame(frame);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (mx < 0) {
        px = e.clientX;
        py = e.clientY;
      }
      mx = e.clientX;
      my = e.clientY;
    };

    const onResize = () => build();

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('resize', onResize);
    build();
    id = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  if (!show) return null;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 999 }}>
      <canvas
        ref={canvasRef}
        style={{
          position: 'fixed',
          inset: 0,
          width: '100%',
          height: '100%',
          touchAction: 'none',
          display: 'block',
        }}
      />
      <button
        type="button"
        onClick={finish}
        style={{
          position: 'fixed',
          right: 20,
          bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))',
          padding: '8px 20px',
          borderRadius: 99,
          border: '1px solid #8b5cf6',
          background: '#0a0712',
          color: '#f6f3ff',
          cursor: 'pointer',
        }}
      >
        Skip
      </button>
    </div>
  );
}
