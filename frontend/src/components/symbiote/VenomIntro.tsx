// VenomIntro.tsx
import { useEffect, useRef, useState } from 'react';
import { animate, motion, AnimatePresence } from 'motion/react';

// Verbatim fragment shader provided by the user (unchanged)
const frag = `precision highp float;
uniform vec2 R; uniform float P,T;
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
vec2 H(vec2 p){
 float A=R.x/R.y, l=length(p);
 vec2 q=p+.25*vec2(no(p*2.+T*.5),no(p*2.-T*.5))-.125;
 vec2 d=q/(length(q)+.001);
 float n=pow(no(d*5.+T*.3),3.), n2=pow(no(d*13.-T*.4),4.);
 float f=length(q/vec2(A,1.))-mix(1.65,-.6,smoothstep(.1,.48,P))+n*.6+n2*.25;
 float beat=.06+.025*pow(sin(T*7.),6.);
 f=max(f,(beat-l)*step(P,.45));
 float o=smoothstep(.66,1.,P);
 if(o>0.) f=min(f,length(q)-o*(A+1.3)*(1.+.5*n+.3*n2)+.03);
 float rid=1.-abs(no(q*5.+no(q*3.+T*.4)*2.)*2.-1.);
 return vec2(sqrt(clamp(f/.25,0.,1.))*.2+pow(rid,4.)*.05*smoothstep(0.,.15,f),f);
}
void main(){
 vec2 p=(gl_FragCoord.xy*2.-R)/R.y; float e=3./R.y; vec2 s=H(p);
 vec3 N=normalize(vec3(s.x-H(p+vec2(e,0)).x,s.x-H(p+vec2(0,e)).x,e));
 vec3 r=reflect(vec3(0,0,-1),N), c=vec3(.008,.005,.016);
 c+=vec3(.55,.3,1.)*pow(max(dot(r,normalize(vec3(-.8,.3,.45))),0.),6.);
 c+=vec3(1.,.15,.55)*pow(max(dot(r,normalize(vec3(.85,-.35,.4))),0.),8.);
 c+=vec3(.95)*pow(max(dot(r,normalize(vec3(-.35,.65,.65))),0.),60.);
 float a=smoothstep(-.006,.006,s.y);
 gl_FragColor=P<.5 ? vec4(mix(vec3(.02,.015,.035),c,a),1.) : vec4(c*a,a);
}`;

export default function VenomIntro() {
  const [show, setShow] = useState(true);
  const [title, setTitle] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const done = () => {
      try {
        sessionStorage.setItem('intro', '1');
      } catch {
        // Ignore storage errors in private browsing
      }
      setShow(false);
    };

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

    const c = ref.current;
    const gl = c?.getContext('webgl');
    if (!c || !gl) return done();

    const pr = gl.createProgram();
    if (!pr) return done();

    const shaders: WebGLShader[] = [];
    for (const [type, src] of [
      [gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const s = gl.createShader(type);
      if (!s) {
        for (const prev of shaders) gl.deleteShader(prev);
        gl.deleteProgram(pr);
        return done();
      }
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(pr, s);
      shaders.push(s);
    }

    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      for (const s of shaders) gl.deleteShader(s);
      gl.deleteProgram(pr);
      return done();
    }

    gl.useProgram(pr);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const k = Math.min(window.devicePixelRatio || 1, 1.5) * 0.75;
    c.width = window.innerWidth * k;
    c.height = window.innerHeight * k;
    gl.viewport(0, 0, c.width, c.height);
    const u = (n: string) => gl.getUniformLocation(pr, n);
    const R = u('R');
    const P = u('P');
    const T = u('T');

    const anim = animate(0, 1, {
      duration: 3.6,
      ease: 'linear',
      onUpdate: (v) => {
        gl.uniform2f(R, c.width, c.height);
        gl.uniform1f(P, v);
        gl.uniform1f(T, v * 3.6);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (c.parentElement) c.parentElement.style.background = 'transparent';
        setTitle(v > 0.46 && v < 0.68);
      },
      onComplete: done,
    });

    return () => {
      anim.stop();
      if (buf) gl.deleteBuffer(buf);
      for (const s of shaders) gl.deleteShader(s);
      gl.deleteProgram(pr);
    };
  }, []);

  if (!show) return null;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 999, background: '#050408' }}>
      <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} />
      <AnimatePresence>
        {title && (
          <motion.h1
            initial={{ opacity: 0, scale: 0.8, filter: 'blur(16px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 1.3, filter: 'blur(10px)' }}
            style={{
              position: 'absolute',
              inset: 0,
              margin: 'auto',
              height: 'fit-content',
              textAlign: 'center',
              color: '#f6f3ff',
              fontFamily: "'Bricolage Grotesque', system-ui, sans-serif",
              fontSize: 'clamp(48px,9vw,120px)',
              textShadow: '0 0 30px #8b5cf6',
              pointerEvents: 'none',
            }}
          >
            Code<span style={{ color: '#c6ff5e' }}>Nadi</span>
          </motion.h1>
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => {
          try {
            sessionStorage.setItem('intro', '1');
          } catch {
            // ignore
          }
          setShow(false);
        }}
        style={{
          position: 'absolute',
          right: 20,
          bottom: 20,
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
