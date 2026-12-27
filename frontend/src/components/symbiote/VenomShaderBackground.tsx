import { useEffect, useRef, useState } from 'react';

// Verbatim vertex & fragment shaders from CodeNadi venom layout.html (unchanged)
const V = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const F = `precision highp float;
uniform vec2 R,M;uniform float T,S;uniform vec2 C;
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
float fb(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*no(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
float blob(vec2 p,vec2 c,float r){vec2 d=p-c;return r*r/(dot(d,d)+.0006);}
vec2 H(vec2 p){
 float A=R.x/R.y,t=T*.18;
 vec2 w=vec2(fb(p*1.6+t),fb(p*1.6-t+7.))-.47;
 vec2 q=p+w*.45;
 vec2 e=q/vec2(max(A,.7),1.);
 float r=length(e);vec2 d=e/(r+.001);
 float n=no(d*4.+vec2(t*1.3,-t));
 float n2=no(d*11.-vec2(t,t*1.7));
 float reach=1.02-.6*pow(n,3.)-.25*pow(n2,4.)+.05*sin(T*.7+n*9.);
 float f=r-reach-.16;
 float m=0.;
 for(int i=0;i<6;i++){float k=float(i);
  vec2 o=vec2(sin(T*(.13+k*.021)+k*2.4)*A*.85,cos(T*(.17+k*.017)+k*1.7)*.85);
  m+=blob(q,o,.045+.012*mod(k,3.));}
 m+=blob(q,M,.09);
 f+=m*.22;
 vec2 o2=q-C;float g=atan(o2.y,o2.x+.0001);
 vec2 dd=vec2(cos(g),sin(g));
 float sp=pow(no(dd*3.5+vec2(T*.35,-T*.2)),3.);
 f=max(f,(S*(.75+.75*sp)-length(o2))*1.6);
 float body=smoothstep(0.,.32,f);
 float rid=1.-abs(fb(q*3.2+w*2.5)*2.-1.);
 float h=sqrt(body)*.22+pow(rid,5.)*.07*smoothstep(.02,.2,f);
 return vec2(h,f);
}
void main(){
 vec2 p=(gl_FragCoord.xy*2.-R)/R.y;
 float e=3./R.y;
 vec2 s=H(p);
 vec3 N=normalize(vec3(s.x-H(p+vec2(e,0)).x,s.x-H(p+vec2(0,e)).x,e));
 vec3 rf=reflect(vec3(0,0,-1),N);
 float glow=fb(p*.9+vec2(T*.05,0));
 vec3 bg=mix(vec3(.035,.02,.07),vec3(.28,.1,.45),smoothstep(.3,.8,glow));
 bg+=vec3(.3,.03,.18)*smoothstep(.45,.85,fb(p*1.3-T*.04));
 bg*=1.-.25*length(p)*.6;
 vec3 col=vec3(.006,.004,.012);
 col+=vec3(.55,.3,1.)*pow(max(dot(rf,normalize(vec3(-.8,.3,.45))),0.),6.);
 col+=vec3(1.,.15,.55)*pow(max(dot(rf,normalize(vec3(.85,-.35,.4))),0.),8.);
 col+=vec3(.9,.93,1.)*pow(max(dot(rf,normalize(vec3(-.35,.65,.65))),0.),60.)*1.3;
 col+=vec3(.8,.85,1.)*smoothstep(.04,0.,abs(rf.y-.45))*smoothstep(.7,.1,abs(rf.x))*.45;
 col+=vec3(.5,.25,.9)*pow(1.-N.z,3.)*.5;
 float aa=smoothstep(-.008,.008,s.y);
 bg*=1.-.6*smoothstep(-.18,0.,s.y);
 vec3 o=mix(bg,col,aa);
 o+=(hs(gl_FragCoord.xy)-.5)/255.;
 gl_FragColor=vec4(o,1.);
}`;

/**
 * Full-screen WebGL venom shader converted verbatim from CodeNadi venom layout.html.
 * Renders both the flowing edge tendrils AND the living spiked centerpiece orb anchored
 * directly to #venom-hero-orb when visible on Home.
 */
export function VenomShaderBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(false);
  const [fallback, setFallback] = useState(false);
  const [paused, setPaused] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    pausedRef.current = paused;
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('venom-still', paused);
    }
  }, [paused]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;

    const gl = c.getContext('webgl');
    if (!gl) {
      setFallback(true);
      return;
    }

    const pr = gl.createProgram();
    if (!pr) {
      setFallback(true);
      return;
    }

    const shaders: WebGLShader[] = [];
    for (const [type, src] of [
      [gl.VERTEX_SHADER, V],
      [gl.FRAGMENT_SHADER, F],
    ] as const) {
      const s = gl.createShader(type);
      if (!s) {
        setFallback(true);
        return;
      }
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(s));
        setFallback(true);
        return;
      }
      gl.attachShader(pr, s);
      shaders.push(s);
    }

    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }

    gl.useProgram(pr);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);

    const uR = gl.getUniformLocation(pr, 'R');
    const uM = gl.getUniformLocation(pr, 'M');
    const uT = gl.getUniformLocation(pr, 'T');
    const uC = gl.getUniformLocation(pr, 'C');
    const uS = gl.getUniformLocation(pr, 'S');

    let T = 8;
    let last = 0;
    let mx = 9;
    let my = 9;
    let x = 9;
    let y = 9;
    let dirty = true;
    let rafId = 0;
    let tabVisible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;

    const onScroll = () => {
      dirty = true;
    };

    const onVisibility = () => {
      tabVisible = document.visibilityState !== 'hidden';
      if (tabVisible && !rafId) {
        last = 0;
        rafId = requestAnimationFrame(frame);
      }
    };

    const onPointerMove = (v: PointerEvent) => {
      mx = (v.clientX * 2 - window.innerWidth) / window.innerHeight;
      my = 1 - (v.clientY * 2) / window.innerHeight;
      if (x > 8) {
        x = mx;
        y = my;
      }
      dirty = true;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(rafId);
      setFallback(true);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    c.addEventListener('webglcontextlost', onContextLost);

    const frame = (now: number) => {
      rafId = 0;
      if (!tabVisible) return;
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      const k = window.innerWidth < 700 ? 0.42 : 0.55;
      const w = Math.round(window.innerWidth * k);
      const h = Math.round(window.innerHeight * k);
      const resized = c.width !== w || c.height !== h;
      if (resized) {
        c.width = w;
        c.height = h;
        gl.viewport(0, 0, w, h);
      }

      const isPaused = pausedRef.current;
      if (!isPaused) {
        T += dt;
        x += (mx - x) * 0.06;
        y += (my - y) * 0.06;
      }

      if (!isPaused || resized || dirty) {
        dirty = false;
        // Old hero orb disabled: LivingCore.tsx renders the 3D centerpiece now
        gl.uniform2f(uC, 99, 99);
        gl.uniform1f(uS, 0);
        gl.uniform2f(uR, w, h);
        gl.uniform2f(uM, x, y);
        gl.uniform1f(uT, T);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
      c.removeEventListener('webglcontextlost', onContextLost);
      if (buf) gl.deleteBuffer(buf);
      for (const s of shaders) gl.deleteShader(s);
      gl.deleteProgram(pr);
    };
  }, []);

  if (fallback) {
    return (
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          background:
            'radial-gradient(circle at 22% 28%, rgba(139, 92, 246, 0.36), transparent 52%), radial-gradient(circle at 78% 68%, rgba(224, 57, 139, 0.28), transparent 55%), #0b0714',
        }}
      />
    );
  }

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="venom-shader-bg"
        style={{
          position: 'fixed',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          zIndex: 0,
          pointerEvents: 'none',
        }}
      />
      <button
        type="button"
        className="venom-pause-btn"
        aria-label={paused ? 'Play background animation' : 'Pause background animation'}
        onClick={() => setPaused((p) => !p)}
      >
        {paused ? 'Play' : 'Pause'}
      </button>
    </>
  );
}
