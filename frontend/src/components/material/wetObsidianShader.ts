/**
 * Wet Obsidian v2 — 3D Raymarched Symbiote Material Shader.
 *
 * Refinements over v1:
 *  - Curved overhead oil-slick studio arc (replaces boxy reflection rectangles).
 *  - Subtle chromatic dispersion (R/G/B offset) on the Fresnel rim.
 *  - Crawling glossy gravity beads sliding slowly across the obsidian skin.
 *  - True pinch-and-snap strand cycle: narrows, separates cleanly, recoils.
 */

export const wetObsidianVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const wetObsidianFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec2 uPointer;      // normalized -1..1, spring-smoothed on CPU
  uniform float uVeins;       // 0..1.4 vein relief strength
  uniform float uWebbing;     // 0..1 satellite strands strength
  uniform float uRim;         // 0..1.6 rim glow strength

  varying vec2 vUv;

  const vec3 VOID_BG  = vec3(0.020, 0.016, 0.031);  // #050408
  const vec3 OBSIDIAN = vec3(0.024, 0.019, 0.039);  // heavy wet obsidian
  const vec3 VIOLET   = vec3(0.545, 0.361, 0.965);  // #8B5CF6
  const vec3 MAGENTA  = vec3(0.878, 0.224, 0.545);  // #E0398B
  const vec3 ACID     = vec3(0.714, 1.000, 0.231);  // #B6FF3B (rare accent)
  const vec3 WHITE_HI = vec3(0.957, 0.945, 0.980);  // #F4F1FA

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash13(i + vec3(0,0,0)), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x),
        f.y
      ),
      mix(
        mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x),
        f.y
      ),
      f.z
    );
  }

  float ridgeFbm(vec3 p) {
    float sum = 0.0;
    float amp = 0.55;
    for (int i = 0; i < 3; i++) {
      float n = noise3(p);
      float r = 1.0 - abs(n * 2.0 - 1.0);
      sum += (r * r) * amp;
      p = p * 2.15 + vec3(1.7, 9.2, 4.3);
      amp *= 0.48;
    }
    return sum;
  }

  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  float sdCapsule(vec3 p, vec3 a, vec3 b, float ra, float rb) {
    vec3 pa = p - a;
    vec3 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    return length(pa - ba * h) - mix(ra, rb, h);
  }

  mat2 rot(float a) {
    float s = sin(a), c = cos(a);
    return mat2(c, -s, s, c);
  }

  // Returns (signed distance, vein height 0..1)
  vec2 mapScene(vec3 p) {
    float t = uTime * 0.48;

    // Heavy lean toward cursor
    vec3 q = p;
    q.xz *= rot(uPointer.x * 0.44 + sin(t * 0.35) * 0.14);
    q.yz *= rot(-uPointer.y * 0.36 + cos(t * 0.28) * 0.10);

    // Core breathing mass built from 3 fused lobes
    vec3 c1 = vec3(sin(t * 0.7) * 0.18, cos(t * 0.55) * 0.14, sin(t * 0.45) * 0.10);
    vec3 c2 = vec3(-0.34 + cos(t * 0.62) * 0.14, -0.22 + sin(t * 0.78) * 0.16, -0.08);
    vec3 c3 = vec3(0.32 + sin(t * 0.81) * 0.15, 0.20 + cos(t * 0.51) * 0.14, 0.12);

    float d = length(q - c1) - 0.84;
    d = smin(d, length(q - c2) - 0.58, 0.42);
    d = smin(d, length(q - c3) - 0.54, 0.42);

    // Heavy liquid swell
    float swell = sin(q.x * 3.1 + t * 1.1) * cos(q.y * 2.8 - t * 0.85) * sin(q.z * 2.6 + t * 0.7);
    d += swell * 0.085;

    // Raised glistening symbiote veins
    float veins = ridgeFbm(q * 2.25 + vec3(t * 0.22, -t * 0.18, t * 0.15));
    d -= pow(veins, 2.2) * 0.058 * uVeins;

    // Crawling gravity beads sliding downward across the obsidian skin
    float by1 = 0.75 - mod(t * 0.34 + 0.1, 1.65);
    float by2 = 0.75 - mod(t * 0.28 + 0.85, 1.65);
    float bead1 = length(q - vec3( 0.28 + sin(by1 * 3.0) * 0.08, by1, 0.68)) - 0.075;
    float bead2 = length(q - vec3(-0.32 + cos(by2 * 2.6) * 0.07, by2, 0.64)) - 0.062;
    d = smin(d, bead1, 0.09);
    d = smin(d, bead2, 0.09);

    // True pinch-and-snap webbing strands
    if (uWebbing > 0.01) {
      float cycA = fract(t * 0.24);
      float cycB = fract(t * 0.19 + 0.42);
      float cycC = fract(t * 0.22 + 0.76);

      // Phase: 0..0.72 stretches & thins -> 0.72..0.82 snaps -> 0.82..1.0 recoils
      float snapA = smoothstep(0.68, 0.76, cycA) * (1.0 - smoothstep(0.86, 1.0, cycA));
      float snapB = smoothstep(0.68, 0.76, cycB) * (1.0 - smoothstep(0.86, 1.0, cycB));
      float snapC = smoothstep(0.68, 0.76, cycC) * (1.0 - smoothstep(0.86, 1.0, cycC));

      float extA = sin(cycA * 3.14159) * 0.56;
      float extB = sin(cycB * 3.14159) * 0.58;
      float extC = sin(cycC * 3.14159) * 0.48;

      vec3 sA = normalize(vec3( 0.86 + uPointer.x * 0.35,  0.46 + uPointer.y * 0.25,  0.30)) * (0.96 + extA);
      vec3 sB = normalize(vec3(-0.88 + uPointer.x * 0.22, -0.40 + uPointer.y * 0.20,  0.24)) * (0.94 + extB);
      vec3 sC = normalize(vec3( 0.10 + uPointer.x * 0.28, -0.92 + uPointer.y * 0.18, -0.16)) * (0.90 + extC);

      float web = 1e3;
      if (snapA < 0.75) {
        web = min(web, sdCapsule(q, c3 * 0.78, sA, mix(0.11, 0.015, snapA), mix(0.032, 0.004, snapA)));
      }
      if (snapB < 0.75) {
        web = min(web, sdCapsule(q, c2 * 0.78, sB, mix(0.10, 0.014, snapB), mix(0.028, 0.004, snapB)));
      }
      if (snapC < 0.75) {
        web = min(web, sdCapsule(q, c1 * 0.58, sC, mix(0.09, 0.012, snapC), mix(0.024, 0.004, snapC)));
      }

      // Detached recoiling droplets remain visible even after snap
      web = smin(web, length(q - sA) - mix(0.16, 0.11, extA), 0.12);
      web = smin(web, length(q - sB) - mix(0.14, 0.095, extB), 0.12);
      web = smin(web, length(q - sC) - mix(0.13, 0.09, extC), 0.12);

      d = smin(d, mix(d + 1.0, web, uWebbing), 0.22);
    }

    return vec2(d, veins);
  }

  vec3 calcNormal(vec3 p) {
    const vec2 e = vec2(1.0, -1.0) * 0.0022;
    return normalize(
      e.xyy * mapScene(p + e.xyy).x +
      e.yyx * mapScene(p + e.yyx).x +
      e.yxy * mapScene(p + e.yxy).x +
      e.xxx * mapScene(p + e.xxx).x
    );
  }

  float calcAO(vec3 p, vec3 n) {
    float occ = 0.0;
    float sca = 1.0;
    for (int i = 0; i < 4; i++) {
      float h = 0.04 + 0.11 * float(i);
      float d = mapScene(p + h * n).x;
      occ += (h - d) * sca;
      sca *= 0.62;
    }
    return clamp(1.0 - 2.2 * occ, 0.0, 1.0);
  }

  // Curved organic oil-slick reflection arc (replaces rectangular strips)
  vec3 oilEnv(vec3 r) {
    float arc = exp(-pow(abs(length(r.xy - vec2(-0.18, 0.28)) - 0.64) * 14.0, 1.6)) * smoothstep(-0.2, 0.5, r.y);
    float rimSweep = exp(-pow(abs(r.x + r.y * 0.45 - 0.58) * 10.0, 1.8));
    float lowBand = exp(-abs(r.y + 0.52) * 9.0) * 0.28;

    vec3 env = vec3(0.0);
    env += WHITE_HI * arc * 1.55;
    env += mix(VIOLET, WHITE_HI, 0.45) * rimSweep * 0.95;
    env += mix(MAGENTA, VIOLET, smoothstep(-0.7, 0.7, r.x)) * lowBand;
    return env;
  }

  void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution.xy) / min(uResolution.x, uResolution.y);

    vec3 ro = vec3(0.0, 0.0, 3.35);
    vec3 rd = normalize(vec3(uv, -1.72));

    float dist = 0.0;
    float hit = 0.0;
    float veinVal = 0.0;
    for (int i = 0; i < 64; i++) {
      vec3 p = ro + rd * dist;
      vec2 m = mapScene(p);
      if (m.x < 0.0022) {
        hit = 1.0;
        veinVal = m.y;
        break;
      }
      dist += m.x * 0.88;
      if (dist > 6.5) break;
    }

    vec3 bg = VOID_BG + mix(VIOLET, MAGENTA, smoothstep(-0.7, 0.7, uv.x)) * exp(-length(uv) * 2.3) * 0.08;

    if (hit < 0.5) {
      float halo = exp(-length(uv) * 2.7) * 0.11 * uRim;
      vec3 col = bg + mix(VIOLET, MAGENTA, 0.5 + 0.5 * sin(uv.y * 2.0 + uTime * 0.3)) * halo;
      col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.004;
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    vec3 p = ro + rd * dist;
    vec3 n = calcNormal(p);
    vec3 v = normalize(ro - p);
    vec3 r = reflect(-v, n);

    float ao = calcAO(p, n);
    float ndv = max(dot(n, v), 0.0);

    // Subtle chromatic dispersion across Fresnel channels (R/G/B offset)
    float fresR = pow(1.0 - clamp(ndv - 0.04, 0.0, 1.0), 3.1);
    float fresG = pow(1.0 - ndv, 3.3);
    float fresB = pow(1.0 - clamp(ndv + 0.04, 0.0, 1.0), 3.6);
    vec3 chromaFres = vec3(fresR, fresG, fresB);
    float fresnelTight = pow(1.0 - ndv, 6.2);

    vec3 lKey = normalize(vec3(-0.52, 0.78, 0.62));
    vec3 lRim = normalize(vec3(0.74, -0.32, -0.52));
    vec3 hKey = normalize(lKey + v);
    vec3 hRim = normalize(lRim + v);

    float specSharp = pow(max(dot(n, hKey), 0.0), 196.0) * 2.0;
    float specBroad = pow(max(dot(n, hKey), 0.0), 28.0) * 0.11;
    float specRim   = pow(max(dot(n, hRim), 0.0), 72.0) * 0.95;

    vec3 col = OBSIDIAN * (0.32 + 0.68 * ao);
    col += oilEnv(r) * (0.28 + 0.72 * fresG) * (0.45 + 0.55 * ao);
    col += WHITE_HI * (specSharp + specBroad);

    // Chromatic violet-magenta Fresnel rim
    vec3 rimPalette = mix(VIOLET, MAGENTA, smoothstep(-0.6, 0.7, n.x - n.y * 0.45 + sin(uTime * 0.35) * 0.2));
    col += rimPalette * (chromaFres * 1.18 + specRim * 0.65) * uRim;

    // Glistening vein ridges
    float veinMask = smoothstep(0.68, 0.92, veinVal) * uVeins;
    col += mix(VIOLET, MAGENTA, 0.42) * veinMask * (0.16 + 0.58 * fresG);

    // Rare acid green (#B6FF3B) tangent ridge glint (<2% area)
    float acidGlint = fresnelTight * smoothstep(0.46, 0.85, n.y) * smoothstep(0.56, 0.88, veinVal);
    col += ACID * acidGlint * 1.15;

    col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.004;
    gl_FragColor = vec4(col, 1.0);
  }
`;
