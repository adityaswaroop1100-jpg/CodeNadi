// VenomSkin.tsx
import { useEffect, useRef } from 'react';

// Verbatim fragment shader provided by the user (unchanged)
const frag = `precision highp float;
uniform vec2 S,M; uniform float T,K,A;
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
float sm(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float H(vec2 p){
 vec2 q=p+7.*vec2(no(p*.045+T*.25),no(p*.045-T*.25))-3.5;
 float d=q.x-3.-18.*pow(no(vec2(q.y*.025-T*.25,1.)),3.);
 d=sm(d,S.x-q.x-2.-11.*pow(no(vec2(q.y*.03+T*.2,5.)),3.),10.);
 d=sm(d,q.y-3.-34.*pow(no(vec2(q.x*.06,T*.18)),4.),12.);
 d=sm(d,S.y-q.y-3.-30.*pow(no(vec2(q.x*.05,9.+T*.15)),3.),12.);
 float u=clamp(q.x/58.,0.,1.);
 float w=sin(u*7.-T*2.)*5.*u;
 d=sm(d,length(vec2(q.x-u*58.,q.y-A-w))-mix(13.,1.5,u),14.);
 for(int i=0;i<3;i++){float k=float(i);
  float y=mod(T*(22.+k*9.)+k*170.,S.y+60.)-30.;
  vec2 c=vec2(9.+5.*sin(k*3.+y*.02),y);
  vec2 v=q-c; v.y*=v.y<0.?.5:1.;
  d=sm(d,length(v)-4.-k,12.);
 }
 d=sm(d,length(q-M)-11.,20.);
 return d;
}
float ht(float d){return sqrt(clamp(-d/10.,0.,1.))*7.;}
void main(){
 vec2 p=vec2(gl_FragCoord.x/K,S.y-gl_FragCoord.y/K);
 float d=H(p), h=ht(d);
 vec3 N=normalize(vec3(h-ht(H(p+vec2(1,0))),ht(H(p+vec2(0,1)))-h,1.));
 vec3 r=reflect(vec3(0,0,-1),N), c=vec3(.012,.006,.022);
 c+=vec3(.55,.3,1.)*pow(max(dot(r,normalize(vec3(-.7,.3,.5))),0.),5.);
 c+=vec3(1.,.2,.55)*pow(max(dot(r,normalize(vec3(.8,-.3,.45))),0.),7.);
 c+=vec3(.95)*pow(max(dot(r,normalize(vec3(-.3,.65,.65))),0.),40.);
 float a=smoothstep(.7,-.7,d);
 float g=exp(-max(d,0.)*.22)*.3*(1.-a);
 gl_FragColor=vec4(c*a+vec3(.55,.3,1.)*g,a+g);
}`;

export default function VenomSkin() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const isJsdom =
      typeof navigator !== 'undefined' && navigator.userAgent?.toLowerCase().includes('jsdom');
    const c = ref.current;
    const box = c?.parentElement;
    if (isJsdom || !c || !box) return;

    const gl = c.getContext('webgl');
    if (!gl) return;

    const pr = gl.createProgram();
    if (!pr) return;

    const shaders: WebGLShader[] = [];
    for (const [type, src] of [
      [gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const s = gl.createShader(type);
      if (!s) {
        for (const prev of shaders) gl.deleteShader(prev);
        gl.deleteProgram(pr);
        return;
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
      return;
    }

    gl.useProgram(pr);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const u = (n: string) => gl.getUniformLocation(pr, n);
    const S = u('S');
    const M = u('M');
    const T = u('T');
    const K = u('K');
    const A = u('A');

    const still =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let mx = -99;
    let my = -99;
    let ay = -99;
    let id = 0;
    let tabVisible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;

    const move = (e: PointerEvent) => {
      const r = box.getBoundingClientRect();
      mx = e.clientX - r.left;
      my = e.clientY - r.top;
    };
    const leave = () => {
      mx = -99;
      my = -99;
    };
    const onVisibility = () => {
      tabVisible = document.visibilityState !== 'hidden';
      if (tabVisible && !id) id = requestAnimationFrame(draw);
    };

    box.addEventListener('pointermove', move);
    box.addEventListener('pointerleave', leave);
    document.addEventListener('visibilitychange', onVisibility);

    const draw = (now: number) => {
      id = 0;
      if (!tabVisible) return;
      const w = box.clientWidth;
      const h = box.clientHeight;
      const k = 0.75;
      if (w > 0 && h > 0) {
        if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) {
          c.width = Math.round(w * k);
          c.height = Math.round(h * k);
          gl.viewport(0, 0, c.width, c.height);
        }
        const on = box.querySelector('[aria-current="page"]');
        if (on) {
          const r = on.getBoundingClientRect();
          const y = r.top + r.height / 2 - box.getBoundingClientRect().top;
          ay = ay < 0 || still ? y : ay + (y - ay) * 0.08;
        }
        gl.uniform2f(S, w, h);
        gl.uniform2f(M, mx, my);
        gl.uniform1f(T, still ? 8 : now / 1000);
        gl.uniform1f(K, c.width / w);
        gl.uniform1f(A, ay);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      id = requestAnimationFrame(draw);
    };

    id = requestAnimationFrame(draw);

    return () => {
      if (id) cancelAnimationFrame(id);
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerleave', leave);
      document.removeEventListener('visibilitychange', onVisibility);
      if (buf) gl.deleteBuffer(buf);
      for (const s of shaders) gl.deleteShader(s);
      gl.deleteProgram(pr);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        zIndex: -1,
        pointerEvents: 'none',
        borderRadius: 'inherit',
      }}
    />
  );
}
