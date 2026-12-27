import { useEffect, useRef, useState } from 'react';

// Verbatim vertex & fragment shaders from Living core.html (unchanged)
const V = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const F = `precision highp float;
uniform vec2 R,M;uniform float T,B;
float sm(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float beat(){float t=mod(T,2.4);return exp(-30.*(t-.2)*(t-.2))+.6*exp(-30.*(t-.6)*(t-.6));}
vec3 turn(vec3 p){float a=M.x*.6+T*.12,b=-M.y*.4;p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;p.yz=mat2(cos(b),sin(b),-sin(b),cos(b))*p.yz;return p;}
float veins(vec3 p){vec3 w=p*4.5+vec3(0,T*.2,0);w+=sin(w.yzx*1.4+T*.3);
 return pow(1.-abs(sin(w.x)+sin(w.y)+sin(w.z))/3.,14.);}
float cap(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-mix(r1,r2,h);}
float map(vec3 p){
 float l=length(p);
 float d=l-.68-.04*beat();
 d+=.075*sin(3.2*p.x+T*.9)*sin(3.6*p.y-T*.7)*sin(3.1*p.z+T*.8);
 d+=.012*sin(22.*l-T*7.)*beat();
 for(int i=0;i<6;i++){float k=float(i),t=T*(.35+.04*k)+k*1.9;
  vec3 dir=normalize(vec3(cos(t),sin(t*.8+k),sin(t)*.6));
  d=sm(d,length(p-dir*(.85+.3*sin(T*.6+k*2.)))-.07-.018*mod(k,3.),.22);
 }
 for(int i=0;i<5;i++){float k=float(i),a=k*1.2566+T*.12;
  vec3 u=normalize(vec3(cos(a),sin(a),.4*sin(T*.5+k*2.))),v=vec3(-u.y,u.x,0);
  float g=.5+.5*sin(T*.8+k*2.3);
  vec3 m=u*(.8+.14*g)+v*.12*sin(T*1.7+k),e=u*(.82+.42*g)+v*.14*sin(T*1.3+k*3.);
  d=sm(d,cap(p,u*.5,m,.11,.035),.12);
  d=sm(d,cap(p,m,e,.035,.015),.05);
  d=sm(d,length(p-e)-.04,.05);
 }
 if(d<.1)d-=.012*veins(p)+.004*veins(p*2.7+3.);
 return d;
}
void main(){
 vec2 uv=(gl_FragCoord.xy*2.-R)/R.y;
 vec3 ro=turn(vec3(0,0,3.4)),rd=turn(normalize(vec3(uv,-2.3)));
 float t=1.8,d=1.,near=9.;
 for(int i=0;i<110;i++){d=map(ro+rd*t);near=min(near,d);if(d<.002||t>5.)break;t+=d*.6;}
 vec3 p=ro+rd*t;
 if(d>.01){float l=length(uv),ph=mod(T-.2,2.4);
  float g=exp(-near*9.)*(.45+.5*beat());
  float ring=exp(-900.*pow(l-.55-ph*.5,2.))*max(0.,1.-ph)*.5;
  vec2 cell=floor(uv*14.+vec2(0,-T*.7)),fr=fract(uv*14.+vec2(0,-T*.7))-.5;
  float h=fract(sin(dot(cell,vec2(12.9,78.2)))*43758.5);
  float sp=step(.95,h)*smoothstep(.14,0.,length(fr))*smoothstep(1.,.6,l)*(.5+.5*sin(T*3.+h*90.));
  vec3 gc=vec3(.55,.3,1.)*g+vec3(1.,.2,.6)*ring+vec3(.71,1.,.23)*sp;
  gl_FragColor=vec4(gc,clamp(g+ring+sp,0.,1.))*smoothstep(1.,.85,max(abs(uv.x),abs(uv.y)));return;}
 vec2 e=vec2(.004,-.004);
 vec3 n=normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));
 vec3 v=-rd,r=reflect(rd,n);
 float f=pow(1.-max(dot(n,v),0.),3.);
 vec3 col=vec3(.008,.005,.016);
 col+=vec3(.55,.3,1.)*(pow(max(dot(r,normalize(vec3(-.8,.3,.3))),0.),5.)*.8+f*.7);
 col+=vec3(1.,.15,.55)*pow(max(dot(r,normalize(vec3(.9,-.3,.1))),0.),6.);
 col+=vec3(.95)*pow(max(dot(r,normalize(vec3(-.4,.65,.6))),0.),50.)*1.2;
 col+=vec3(.6,.7,1.)*smoothstep(.07,0.,abs(r.y-.55))*smoothstep(.8,.2,abs(r.x))*.5;
 float ao=clamp(1.-4.*(.08-map(p+n*.08))*1.5,.25,1.);
 col*=ao;
 col+=vec3(.9,.93,1.)*pow(max(dot(r,normalize(vec3(.45,.5,.75))),0.),140.);
 col+=vec3(.25,.45,1.)*f*max(n.x,0.)*.6;
 col+=vec3(.012,.008,.02)*max(n.y,0.);
 col=pow(col/(1.+col*.25),vec3(.95));
 col+=(.5+.5*cos(6.283*(f*1.3+vec3(0,.33,.67))))*f*.22;
 float vn=veins(p);
 col+=mix(vec3(.55,.2,1.),vec3(.71,1.,.23),beat())*vn*(.25+1.1*beat());
 gl_FragColor=vec4(col,1.);
}`;

/**
 * 3D Living Liquid Core converted verbatim from Living core.html.
 * - Transparent premultiplied-alpha WebGL canvas (no page background).
 * - Full Strict Mode safe cleanup (rAF, listeners, observer, WebGL resources).
 * - Pauses when off-screen or tab is hidden; keeps adaptive resolution scaling.
 * - Still frame for prefers-reduced-motion; soft violet glow fallback if WebGL fails.
 */
export function LivingCore() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;

    const isJsdom =
      typeof navigator !== 'undefined' && navigator.userAgent?.toLowerCase().includes('jsdom');
    if (isJsdom) {
      setFallback(true);
      return;
    }

    const gl = c.getContext('webgl', { premultipliedAlpha: true });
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
        gl.deleteShader(s);
        for (const prev of shaders) gl.deleteShader(prev);
        gl.deleteProgram(pr);
        setFallback(true);
        return;
      }
      gl.attachShader(pr, s);
      shaders.push(s);
    }

    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      for (const s of shaders) gl.deleteShader(s);
      gl.deleteProgram(pr);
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

    const U = (n: string) => gl.getUniformLocation(pr, n);
    const uR = U('R');
    const uM = U('M');
    const uT = U('T');
    const uB = U('B');

    const still =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let mx = 0;
    let my = 0;
    let x = 0;
    let y = 0;
    let q = 1;
    let prev = 0;
    let slow = 0;
    let rafId = 0;
    let inView = true;
    let tabVisible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;
    let renderedStill = false;

    const onPointerMove = (e: PointerEvent) => {
      const rect = c.getBoundingClientRect();
      mx = Math.max(-1, Math.min(1, (e.clientX - rect.left - rect.width / 2) / 500));
      my = Math.max(-1, Math.min(1, (rect.top + rect.height / 2 - e.clientY) / 500));
    };

    const onVisibility = () => {
      tabVisible = document.visibilityState !== 'hidden';
      if (tabVisible && inView && !rafId) {
        prev = 0;
        rafId = requestAnimationFrame(frame);
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      setFallback(true);
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          inView = Boolean(entries[0]?.isIntersecting);
          if (inView && tabVisible && !rafId) {
            prev = 0;
            rafId = requestAnimationFrame(frame);
          }
        },
        { threshold: 0.01 },
      );
      io.observe(c);
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    c.addEventListener('webglcontextlost', onContextLost);

    const frame = (now: number) => {
      rafId = 0;
      if (!inView || !tabVisible) return;

      if (!still && prev && now - prev < 200) {
        slow = now - prev > 28 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 40 && q > 0.55) {
          q -= 0.15;
          slow = 0;
        }
      }
      prev = now;

      const s = Math.max(
        1,
        Math.min(380, Math.round((c.clientWidth || 280) * Math.min(window.devicePixelRatio || 1, 1.25) * q)),
      );
      const resized = c.width !== s;
      if (resized) {
        c.width = c.height = s;
        gl.viewport(0, 0, s, s);
      }

      if (!still || resized || !renderedStill) {
        x += (mx - x) * 0.07;
        y += (my - y) * 0.07;
        const t = still ? 1 : now / 1000;
        gl.uniform2f(uR, s, s);
        gl.uniform2f(uM, x, y);
        gl.uniform1f(uT, t);
        gl.uniform1f(uB, still ? 1 : Math.min(1, Math.abs((t % 4.5) - 0.15) / 0.13));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        renderedStill = true;
      }

      if (!still) {
        rafId = requestAnimationFrame(frame);
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      io?.disconnect();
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
        className="living-core-fallback"
        aria-label="3D living liquid core"
        role="img"
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className="living-core-canvas"
      aria-label="3D living liquid core"
    />
  );
}
