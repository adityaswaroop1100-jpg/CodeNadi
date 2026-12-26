/**
 * Full-screen symbiote liquid fragment shader.
 *
 * One uniform (uProgress, 0..1) drives the whole 3.5s opening sequence:
 *   0.000-0.143  heartbeat droplet
 *   0.143-0.400  tendrils shoot in from edges and corners, branching
 *   0.400-0.630  liquid floods the viewport with rippling highlights
 *   0.630-0.800  mass folds into a creature-like form that lunges at the viewer
 *   0.800-1.000  tears open from the centre; strands stretch and snap
 *
 * Rendering: 2D metaball signed-distance field with smooth-minimum blending,
 * fbm noise distortion, fake normals from a dome height profile, glossy
 * specular highlights and violet-magenta fresnel rim light.
 */

export const symbioteVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const symbioteFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uProgress;
  uniform vec2 uResolution;
  varying vec2 vUv;

  const vec3 BACKDROP = vec3(0.020, 0.016, 0.031);   // #050408
  const vec3 SURFACE  = vec3(0.059, 0.047, 0.090);   // #0F0C17
  const vec3 VIOLET   = vec3(0.545, 0.361, 0.965);   // #8B5CF6
  const vec3 MAGENTA  = vec3(0.878, 0.224, 0.545);   // #E0398B
  const vec3 HILITE   = vec3(0.957, 0.945, 0.980);   // #F4F1FA

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  float smax(float a, float b, float k) {
    return -smin(-a, -b, k);
  }

  float sdCapsule(vec2 p, vec2 a, vec2 b, float ra, float rb) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    return length(pa - ba * h) - mix(ra, rb, h);
  }

  float phase(float p, float a, float b) {
    return clamp((p - a) / (b - a), 0.0, 1.0);
  }

  float easeOut(float t) { return 1.0 - pow(1.0 - t, 3.0); }
  float easeInOut(float t) { return t * t * (3.0 - 2.0 * t); }

  float creature(vec2 cp) {
    float c = smin(length(cp) - 0.24, length(cp - vec2(0.0, 0.13)) - 0.19, 0.10);
    c = smin(c, sdCapsule(cp, vec2(-0.10, 0.06), vec2(-0.44, 0.30), 0.10, 0.018), 0.09);
    c = smin(c, sdCapsule(cp, vec2( 0.10, 0.06), vec2( 0.44, 0.30), 0.10, 0.018), 0.09);
    c = smin(c, sdCapsule(cp, vec2(-0.08,-0.10), vec2(-0.38,-0.40), 0.08, 0.014), 0.09);
    c = smin(c, sdCapsule(cp, vec2( 0.08,-0.10), vec2( 0.38,-0.40), 0.08, 0.014), 0.09);
    // Two shallow pale "eye" hollows give the mass an abstract, creature-like read.
    c = smax(c, -(length((cp - vec2(-0.09, 0.15)) * vec2(1.0, 2.1)) - 0.045), 0.03);
    c = smax(c, -(length((cp - vec2( 0.09, 0.15)) * vec2(1.0, 2.1)) - 0.045), 0.03);
    return c;
  }

  float field(vec2 p) {
    float t = uTime;
    float pr = uProgress;
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 halfSize = vec2(0.5 * aspect, 0.5);

    float pTend  = easeOut(phase(pr, 0.143, 0.40));
    float pFlood = easeInOut(phase(pr, 0.40, 0.63));
    float pFold  = easeInOut(phase(pr, 0.63, 0.80));
    float pTear  = phase(pr, 0.80, 1.0);

    // Organic noise distortion of the whole surface.
    vec2 q = p + (vec2(fbm(p * 3.0 + t * 0.25), fbm(p * 3.0 - t * 0.21)) - 0.5) * 0.05;

    // 1. Heartbeat droplet (double-thump pulse).
    float beat = pow(max(0.0, sin(t * 7.0)), 10.0) * 0.6
               + pow(max(0.0, sin(t * 7.0 - 0.9)), 14.0) * 0.35;
    float d = length(q) - (0.034 + 0.016 * beat + 0.06 * pTend);

    // 2. Tendrils from four edges and four corners, each with a branch.
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float ang = fi * 0.785398 + 0.22;
      vec2 dir = vec2(cos(ang), sin(ang));
      vec2 edge = dir / max(abs(dir.x) / halfSize.x, abs(dir.y) / halfSize.y) * 1.1;
      float delay = hash(vec2(fi, 3.7)) * 0.28;
      float g = clamp((pTend - delay) / (1.0 - delay), 0.0, 1.0);
      if (g <= 0.0 && pFlood <= 0.0) continue;
      vec2 tip = mix(edge, edge * 0.1, g);
      vec2 perp = vec2(-dir.y, dir.x);
      vec2 mid = mix(edge, tip, 0.5) + perp * sin(t * 2.2 + fi * 1.7) * 0.045 * g;
      float r0 = 0.055 * g + 0.002;
      float r1 = 0.012 * g + 0.001;
      float rm = mix(r0, r1, 0.5);
      float c = min(sdCapsule(q, edge, mid, r0, rm), sdCapsule(q, mid, tip, rm, r1));
      float side = mod(fi, 2.0) < 1.0 ? 1.0 : -1.0;
      vec2 btip = mid + (perp * side * 0.2 + (tip - mid) * 0.3) * g;
      c = min(c, sdCapsule(q, mid, btip, r0 * 0.5, 0.002));
      d = smin(d, c, 0.06);
    }

    // 3. Flood: the field swells until it swallows the viewport, with ripples.
    d -= pFlood * 1.25;
    d += sin(length(q) * 42.0 - t * 6.0) * 0.008 * pFlood * (1.0 - pFold);

    // 4. Fold inward into a creature form that lunges toward the viewer.
    float zoom = 1.0 + pFold * pFold * 3.2 + pTear * 1.8;
    float cr = creature(q / zoom) * zoom;
    d = mix(d, cr, pFold);

    // 5. Tear open from the centre; strands stretch then snap in sequence.
    if (pTear > 0.0) {
      float holeR = easeOut(pTear) * 1.35;
      float hole = length(q * vec2(0.82, 1.0)) - holeR;
      d = smax(d, -hole, 0.05);
      for (int s = 0; s < 6; s++) {
        float fs = float(s);
        float ang = fs * 0.5236 + 0.35;
        vec2 dir = vec2(cos(ang), sin(ang));
        vec2 a = -dir * (holeR + 0.06);
        vec2 b =  dir * (holeR + 0.06);
        float snapAt = 0.18 + fs * 0.09;
        float life = 1.0 - clamp((pTear - snapAt) / 0.07, 0.0, 1.0);
        if (life <= 0.0) continue;
        float sag = sin(t * 3.0 + fs) * 0.03 * pTear;
        vec2 m = vec2(-dir.y, dir.x) * sag;
        float thin = mix(0.003, 0.012, life) * (1.0 - pTear * 0.5);
        float strand = min(sdCapsule(q, a, m, thin * 1.6, thin), sdCapsule(q, m, b, thin, thin * 1.6));
        d = smin(d, strand, 0.02);
      }
    }

    return d;
  }

  float dome(float d) {
    float x = clamp(-d / 0.09, 0.0, 1.0);
    return sqrt(1.0 - (1.0 - x) * (1.0 - x));
  }

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
    float t = uTime;

    float d = field(p);
    float px = 1.6 / max(uResolution.y, 1.0);
    float alpha = 1.0 - smoothstep(-px, px, d);

    // Fake normals from the dome height profile.
    float e = 0.0028;
    float h  = dome(d);
    float hx = dome(field(p + vec2(e, 0.0)));
    float hy = dome(field(p + vec2(0.0, e)));
    float k = 0.085 / e;
    vec3 n = normalize(vec3(-(hx - h) * k, -(hy - h) * k, 1.0));

    // Wet micro-ripples across the surface.
    float pFlood = phase(uProgress, 0.40, 0.63);
    n.xy += (vec2(fbm(p * 15.0 + t * 0.6), fbm(p * 15.0 - t * 0.5)) - 0.5) * (0.18 + 0.22 * pFlood);
    n = normalize(n);

    vec3 L = normalize(vec3(-0.45, 0.6, 0.85));
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 H = normalize(L + V);
    float ndh = max(dot(n, H), 0.0);
    float spec = pow(ndh, 110.0) * 1.5 + pow(ndh, 14.0) * 0.1;
    float diff = max(dot(n, L), 0.0);
    float fres = pow(1.0 - max(n.z, 0.0), 2.6);

    vec3 rimCol = mix(VIOLET, MAGENTA, 0.5 + 0.5 * sin(p.x * 2.6 + p.y * 1.8 + t * 0.8));
    vec3 liquid = SURFACE * (0.45 + 0.35 * diff) + rimCol * fres * 1.25 + HILITE * spec;

    // Soft violet halo just outside the liquid edge.
    float glow = exp(-max(d, 0.0) * 38.0) * 0.32 * (1.0 - alpha);
    vec3 glowCol = mix(VIOLET, MAGENTA, 0.35);

    float pTear = phase(uProgress, 0.80, 1.0);
    float backdropA = 1.0 - smoothstep(0.0, 0.04, pTear);

    // Composite (premultiplied): backdrop -> halo -> liquid.
    vec3 pc = BACKDROP * backdropA;
    float a = backdropA;
    pc = glowCol * glow + pc * (1.0 - glow);
    a = glow + a * (1.0 - glow);
    pc = liquid * alpha + pc * (1.0 - alpha);
    a = alpha + a * (1.0 - alpha);

    gl_FragColor = vec4(pc / max(a, 1e-4), clamp(a, 0.0, 1.0));
  }
`;
