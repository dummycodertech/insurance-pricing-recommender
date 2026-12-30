import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { TIER_CONFIGS, type QualityTier } from "../../lib/quality";
import { rendererManager, type RenderTask } from "../../lib/rendererManager";
import { getDomainWarpTargets, getHeroElement } from "./domainWarpRegistry";

// >>> HeroScene (E1 curl-noise particle wave + E6 god rays + E9 domain-warp cards)
// Single raw WebGL2 context managed by rendererManager on "/" (no Three.js).
// Scroll progress is read from an external mutable ref updated by GSAP
// ScrollTrigger so scrolling triggers zero React re-renders.

const MAX_PARTICLES = TIER_CONFIGS.high.particleCount; // 40,000
const LOW_PARTICLES = TIER_CONFIGS.low.particleCount; // 12,000
const ROUTE_KEY = "/";
const WARP_FBO_W = 160;
const WARP_FBO_H = 120;

// >>> E6 God Rays shaders (NaN-safe for ANGLE/D3D11)
const GOD_RAYS_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  // Full-screen triangle from gl_VertexID (no VBO required)
  vec2 pos = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const GOD_RAYS_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform float uScroll;
uniform float uAspect;

void main() {
  vec3 base = vec3(0.027, 0.031, 0.043); // #07080B

  vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);

  // Subtle violet atmospheric wash behind the wave field (atmosphere only)
  float dHero = length(vec2(p.x * 0.72, p.y - 0.04));
  float violetWash = exp(-dHero * dHero * 1.45) * (1.0 - 0.45 * uScroll);
  vec3 col = base + vec3(0.231, 0.165, 0.478) * violetWash * 0.34; // #3B2A7A

  // Soft arc of light behind the headline (ref-1)
  vec2 arcCenter = vec2(0.0, -0.36);
  float arcDist = length(vec2(p.x * 0.82, p.y - arcCenter.y));
  float arcBand = exp(-((arcDist - 0.72) * (arcDist - 0.72)) * 16.0);
  float arcMask = smoothstep(-0.10, 0.24, p.y) * (1.0 - 0.65 * uScroll);
  col += vec3(0.906, 0.620, 0.020) * arcBand * arcMask * 0.14;

  // Secondary faint arc behind the rising dashboard window
  float dashGlow = exp(-length(vec2(p.x * 0.65, (p.y + 0.38) * 1.5)) * 2.2);
  col += vec3(0.839, 0.478, 0.184) * dashGlow * (0.05 + 0.06 * smoothstep(0.1, 0.6, uScroll));

  // E6 God Rays: sharpened sine beams, capped at <= 18% opacity
  vec2 origin = vec2(-0.18 * uAspect, 0.78);
  vec2 d = p - origin;
  float ang = atan(d.y, d.x);
  float dist = length(d);

  float r1 = pow(max(sin(ang * 7.5 + uTime * 0.10), 0.0001), 10.0);
  float r2 = pow(max(sin(ang * 13.0 - uTime * 0.07 + 1.4), 0.0001), 14.0);
  float r3 = pow(max(sin((p.x * 0.85 + p.y * 0.48) * 8.0 + uTime * 0.09), 0.0001), 12.0);
  float rayShape = clamp(r1 * 0.55 + r2 * 0.32 + r3 * 0.40, 0.0, 1.0);
  float radialFade = exp(-dist * 0.92) * smoothstep(0.0, 0.45, vUv.y);
  float rayOpacity = min(0.16, rayShape * radialFade * 0.18) * (1.0 - 0.35 * uScroll);

  vec3 rayColor = mix(vec3(0.55, 0.48, 0.92), vec3(0.95, 0.72, 0.32), smoothstep(0.25, 0.85, vUv.x * 0.5 + (1.0 - vUv.y) * 0.5));
  col += rayColor * rayOpacity;

  // Seamless fade into #07080B at bottom edge
  float bottomFade = smoothstep(0.0, 0.18, vUv.y);
  col = mix(base, col, bottomFade);

  // Subtle top vignette
  float topFade = 0.88 + 0.12 * smoothstep(1.0, 0.72, vUv.y);
  col *= topFade;

  fragColor = vec4(col, 1.0);
}
`;

// >>> E1 Curl-Noise Particle Wave shaders
// Attribute layout: aSeed = vec4(u, v, lane, rand)
// u in [-1, 1], v in [0, 1], lane in {0.0 pricing, 1.0 ranking}, rand in [0, 1]
const PARTICLE_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec4 aSeed;

uniform float uTime;
uniform float uScroll;
uniform float uAspect;
uniform float uDpr;
uniform vec2 uPointer;
uniform float uPointerActive;

out vec3 vColor;
out float vAlpha;

// Fast, divergence-free 2D curl from smooth trig stream function (zero NaN risk)
vec2 curl2(vec2 p, float t) {
  float eps = 0.025;
  float nx1 = sin(p.x * 2.1 + t * 0.55) * cos((p.y + eps) * 2.3 - t * 0.42)
            + 0.45 * sin((p.x + p.y + eps) * 3.7 - t * 0.35);
  float nx2 = sin(p.x * 2.1 + t * 0.55) * cos((p.y - eps) * 2.3 - t * 0.42)
            + 0.45 * sin((p.x + p.y - eps) * 3.7 - t * 0.35);
  float ny1 = sin((p.x + eps) * 2.1 + t * 0.55) * cos(p.y * 2.3 - t * 0.42)
            + 0.45 * sin((p.x + eps + p.y) * 3.7 - t * 0.35);
  float ny2 = sin((p.x - eps) * 2.1 + t * 0.55) * cos(p.y * 2.3 - t * 0.42)
            + 0.45 * sin((p.x - eps + p.y) * 3.7 - t * 0.35);
  float dpsi_dy = (nx1 - nx2) / (2.0 * eps);
  float dpsi_dx = (ny1 - ny2) / (2.0 * eps);
  return vec2(dpsi_dy, -dpsi_dx);
}

void main() {
  float u = aSeed.x;
  float v = aSeed.y;
  float lane = aSeed.z;
  float rnd = aSeed.w;

  // --- Rest state (uScroll = 0): ref-3 sweeping perspective dot-mesh wave ---
  float wx = u * 2.65;
  float wz = mix(0.95, 5.2, v);

  float h1 = sin(wx * 1.15 - wz * 0.72 + uTime * 0.45) * 0.34;
  float h2 = cos(wx * 0.68 + wz * 1.28 - uTime * 0.31) * 0.24;
  float h3 = sin((wx * 0.52 - wz * 0.42) * 2.4 + uTime * 0.22) * 0.14;
  // Flanking crests rise higher while center dips gently behind headline for contrast
  float flank = 0.55 + 0.58 * smoothstep(0.18, 0.92, abs(u));
  float wy = (h1 + h2 + h3) * flank - 0.36;

  float persp = 1.65 / max(wz, 0.5);
  float narrowDrop = (uAspect < 0.78) ? -0.18 : 0.0;
  vec2 wavePos = vec2(wx * persp / max(uAspect * 0.56, 0.55), wy * persp * 1.25 + 0.04 + narrowDrop);

  // Normalized crest height for ref-3 color mapping
  float crest = clamp((h1 + h2 + h3) * flank * 1.35 + 0.48, 0.0, 1.0);

  // --- Settled state (uScroll = 1): two non-touching parallel ribbons ---
  // Both sit in the upper open sky above the rising dashboard console.
  // Pricing (lane 0) upper amber ribbon; Ranking (lane 1) lower lime ribbon.
  float spread = (rnd - 0.5) * 0.018;
  float ribbonWaveA = sin(u * 2.9 + uTime * 0.55) * 0.016 + cos(u * 5.2 - uTime * 0.3) * 0.005;
  float ribbonWaveB = sin(u * 2.6 - uTime * 0.48 + 1.2) * 0.016 + cos(u * 4.9 + uTime * 0.26) * 0.005;
  float targetY = mix(0.66 + ribbonWaveA, 0.48 + ribbonWaveB, lane) + spread;
  float ribbonX = u * 0.98;
  vec2 ribbonPos = vec2(ribbonX, targetY);

  // --- Curl-noise transition (peaks mid-scroll, reversible) ---
  float s = clamp(uScroll, 0.0, 1.0);
  float ribbonMix = smoothstep(0.28, 0.84, s);
  vec2 basePos = mix(wavePos, ribbonPos, ribbonMix);

  float swirlEnv = sin(s * 3.14159265);
  float curlStrength = swirlEnv * swirlEnv * 0.24 + swirlEnv * 0.16;
  vec2 c1 = curl2(basePos * 1.15 + vec2(lane * 1.7, -lane * 1.3), uTime * 0.7 + s * 4.2);
  vec2 c2 = curl2(basePos * 2.4 + c1 * 0.45, -uTime * 0.5 + s * 2.8);
  vec2 pos = basePos + (c1 * 0.72 + c2 * 0.28) * curlStrength;

  // --- Pointer gentle local push ---
  if (uPointerActive > 0.001) {
    vec2 toPt = pos - uPointer;
    float d2 = dot(toPt, toPt);
    float push = exp(-d2 * 10.5) * uPointerActive * 0.13;
    vec2 dir = toPt / max(sqrt(d2), 0.001);
    vec2 tangent = vec2(-dir.y, dir.x);
    pos += (dir * 0.75 + tangent * 0.45) * push;
  }

  // --- Color palette (strict token hues: amber, ember, violet wash, lime) ---
  vec3 violet = vec3(0.310, 0.220, 0.620); // deep #3B2A7A lifted slightly for additive visibility
  vec3 ember = vec3(0.839, 0.478, 0.184);  // #D67A2F
  vec3 amber = vec3(0.906, 0.620, 0.020);  // #E79E05
  vec3 cream = vec3(0.957, 0.945, 0.918);  // #F4F1EA
  vec3 lime = vec3(0.725, 0.800, 0.184);   // #B9CC2F

  // Rest wave color: violet troughs -> ember mid -> amber/cream crest (ref-3)
  vec3 waveCol = mix(violet, ember, smoothstep(0.18, 0.58, crest));
  waveCol = mix(waveCol, amber, smoothstep(0.55, 0.85, crest));
  waveCol = mix(waveCol, cream, smoothstep(0.84, 1.0, crest) * 0.55);

  // Ribbon colors: amber "pricing" vs lime "ranking"
  vec3 pricingCol = mix(ember, amber, 0.65 + 0.35 * sin(u * 3.0 + uTime));
  pricingCol = mix(pricingCol, cream, 0.18 * (1.0 - abs(spread) / 0.025));
  vec3 rankingCol = mix(vec3(0.424, 0.486, 0.157), lime, 0.75 + 0.25 * cos(u * 3.0 - uTime));
  rankingCol = mix(rankingCol, cream, 0.14 * (1.0 - abs(spread) / 0.025));
  vec3 ribbonCol = mix(pricingCol, rankingCol, lane);

  float colorMix = smoothstep(0.14, 0.58, s);
  vColor = mix(waveCol, ribbonCol, colorMix);

  // --- Depth & headline-legibility alpha ---
  float depthFade = smoothstep(0.0, 0.12, v) * (1.0 - 0.54 * v);
  float edgeFade = 1.0 - smoothstep(0.84, 1.05, abs(pos.x));
  // Gently quiet points directly behind the central headline at rest
  float headDist = length(vec2(pos.x * 1.15, (pos.y - 0.24) * 2.1));
  float centerQuiet = mix(1.0, smoothstep(0.16, 0.55, headDist) * 0.72 + 0.28, 1.0 - ribbonMix);

  float baseAlpha = mix(0.34 + 0.42 * crest, 0.56, ribbonMix);
  vAlpha = clamp(baseAlpha * mix(depthFade * 1.5, 1.0, ribbonMix) * edgeFade * centerQuiet, 0.0, 0.90);

  // Point size scales with depth and DPR
  float sizeWave = mix(3.8, 1.7, v) + crest * 1.1;
  float sizeRibbon = 2.2 + 1.1 * (1.0 - abs(spread) / 0.014);
  gl_PointSize = clamp(mix(sizeWave, sizeRibbon, ribbonMix) * uDpr, 1.0, 7.0);
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const PARTICLE_FRAG = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
out vec4 fragColor;

void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;
  float core = exp(-r2 * 15.0);
  fragColor = vec4(vColor, vAlpha * core);
}
`;

// >>> E9 Domain-Warping liquid shaders (low-res FBO pass -> rounded SDF upscale)
const WARP_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const WARP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform float uTone; // 0.0 = amber (pricing), 1.0 = olive (ranking)

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  // ~20s periodic liquid cycle
  float t = uTime * 0.31415926;
  vec2 drift = vec2(cos(t), sin(t)) * 0.65;
  vec2 p = (vUv - 0.5) * vec2(2.6, 2.9);

  vec2 q = vec2(
    fbm(p + drift),
    fbm(p + vec2(5.2, 1.3) - drift * 0.8)
  );
  vec2 r = vec2(
    fbm(p + 2.8 * q + vec2(1.7, 9.2) + drift * 0.55),
    fbm(p + 2.8 * q + vec2(8.3, 2.8) - drift * 0.45)
  );
  float f = fbm(p + 2.5 * r);
  float ridge = smoothstep(0.28, 0.86, f);
  float caustic = smoothstep(0.45, 0.92, length(r) * 0.72 + f * 0.45);

  // Amber / Motor Pricing (clean luminous gold/ember over deep espresso, never muddy brown)
  vec3 aDark = vec3(0.070, 0.024, 0.008);
  vec3 aMid = vec3(0.910, 0.420, 0.130);
  vec3 aBright = vec3(0.960, 0.650, 0.040);
  vec3 aCream = vec3(1.000, 0.945, 0.800); // #FFF1CC
  vec3 colAmber = mix(aDark, aMid, smoothstep(0.06, 0.46, ridge));
  colAmber = mix(colAmber, aBright, smoothstep(0.32, 0.72, ridge));
  colAmber = mix(colAmber, aCream, smoothstep(0.56, 0.96, caustic) * 0.78);

  // Olive / Product Ranking (clean luminous chartreuse/lime over deep moss)
  vec3 oDark = vec3(0.032, 0.052, 0.016);
  vec3 oMid = vec3(0.424, 0.541, 0.106);
  vec3 oBright = vec3(0.769, 0.859, 0.204);
  vec3 oCream = vec3(0.933, 0.961, 0.745); // #EEF5BE
  vec3 colOlive = mix(oDark, oMid, smoothstep(0.06, 0.46, ridge));
  colOlive = mix(colOlive, oBright, smoothstep(0.32, 0.72, ridge));
  colOlive = mix(colOlive, oCream, smoothstep(0.56, 0.96, caustic) * 0.72);

  // Lift upper-right diagonally to mirror ref-2 optical light angle
  float sheen = smoothstep(-0.25, 0.92, vUv.x * 0.62 + vUv.y * 0.62);
  vec3 col = mix(colAmber, colOlive, uTone);
  col = mix(col * 0.82, col * 1.18, sheen);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const WARP_BLIT_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const WARP_BLIT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uSizePx;
uniform float uRadiusPx;

void main() {
  vec2 p = (vUv - 0.5) * uSizePx;
  vec2 halfSize = uSizePx * 0.5 - vec2(uRadiusPx);
  vec2 q = abs(p) - halfSize;
  float dist = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - uRadiusPx;
  float mask = 1.0 - smoothstep(-0.75, 0.75, dist);
  if (mask <= 0.001) discard;
  vec3 col = texture(uTex, vUv).rgb;
  fragColor = vec4(col, mask);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

// Deterministic stratified ordering so the first LOW_PARTICLES items evenly span
// the entire mesh and both ribbons (no visual holes when dropping to low tier).
function buildParticleSeeds(): Float32Array {
  const cols = 250;
  const rows = 160; // 250 * 160 = 40,000
  const total = cols * rows;
  const data = new Float32Array(total * 4);

  let state = 1337;
  const nextRand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  for (let i = 0; i < total; i++) {
    // 29999 is coprime to 40000, 250, and 160 so the first 12,000 span both lanes evenly
    const idx = (i * 29999) % total;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const u = (col / (cols - 1)) * 2.0 - 1.0 + (nextRand() - 0.5) * 0.008;
    const v = row / (rows - 1);
    const lane = row % 2 === 0 ? 0.0 : 1.0; // alternating rows guarantee identical density in both ribbons
    const rnd = nextRand();

    const off = i * 4;
    data[off] = u;
    data[off + 1] = v;
    data[off + 2] = lane;
    data[off + 3] = rnd;
  }
  return data;
}

function computeScissor(el: HTMLElement | null, canvasH: number, dpr: number) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  if (r.bottom <= 0 || r.top >= window.innerHeight) return null;
  const vx = Math.max(0, Math.round(r.left * dpr));
  const vw = Math.max(0, Math.round(r.width * dpr));
  const vh = Math.max(0, Math.round(r.height * dpr));
  const vy = Math.round(canvasH - r.bottom * dpr);
  return { r, vx, vy, vw, vh };
}

function isHeroInViewport(): boolean {
  const hero = getHeroElement();
  if (!hero) return true;
  const r = hero.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight;
}

export interface HeroSceneProps {
  scrollProgressRef: MutableRefObject<number>;
  labelPricingRef?: MutableRefObject<HTMLSpanElement | null>;
  labelRankingRef?: MutableRefObject<HTMLSpanElement | null>;
  onFallbackChange?: (useFallback: boolean) => void;
}

export default function HeroScene({
  scrollProgressRef,
  labelPricingRef,
  labelRankingRef,
  onFallbackChange,
}: HeroSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerTargetRef = useRef({ x: 0, y: 0, active: 0 });
  const pointerSmoothRef = useRef({ x: 0, y: 0, active: 0 });
  const [tier, setTier] = useState<QualityTier>(() => rendererManager.getTier());
  const [contextLost, setContextLost] = useState(false);

  // Subscribe to tier and context-loss state
  useEffect(() => {
    const unsubTier = rendererManager.subscribeTier(setTier);
    const unsubStats = rendererManager.subscribeStats((s) => {
      if (s.activeRoute === ROUTE_KEY) {
        setContextLost(s.contextLost);
      }
    });
    return () => {
      unsubTier();
      unsubStats();
    };
  }, []);

  useEffect(() => {
    onFallbackChange?.(tier === "static" || contextLost);
  }, [tier, contextLost, onFallbackChange]);

  // Pointer parallax / local particle push (fine pointers only)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const w = Math.max(window.innerWidth, 1);
      const h = Math.max(window.innerHeight, 1);
      const nx = (e.clientX / w) * 2.0 - 1.0;
      const ny = 1.0 - (e.clientY / h) * 2.0;
      pointerTargetRef.current.x = Math.max(-1.2, Math.min(1.2, nx));
      pointerTargetRef.current.y = Math.max(-1.2, Math.min(1.2, ny));
      pointerTargetRef.current.active = 1.0;
    };
    const onLeave = () => {
      pointerTargetRef.current.active = 0.0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  const wantsWebGL = tier !== "static";

  // Attach single WebGL2 context and register E6 + E1 + E9 tasks
  useEffect(() => {
    if (!wantsWebGL) {
      rendererManager.disposeRoute(ROUTE_KEY);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = rendererManager.attachCanvas(ROUTE_KEY, canvas);
    if (!gl) return;

    // >>> Task 0: E6 God Rays (clipped strictly to hero section)
    let rayProg: WebGLProgram | null = null;
    let rayUniforms: {
      time: WebGLUniformLocation | null;
      scroll: WebGLUniformLocation | null;
      aspect: WebGLUniformLocation | null;
    } | null = null;
    let rayVao: WebGLVertexArrayObject | null = null;

    const godRaysTask: RenderTask = {
      id: "hero-god-rays",
      order: 0,
      isVisible: isHeroInViewport,
      init: (ctx) => {
        rayProg = linkProgram(ctx, GOD_RAYS_VERT, GOD_RAYS_FRAG);
        if (!rayProg) return;
        rayVao = ctx.createVertexArray();
        rayUniforms = {
          time: ctx.getUniformLocation(rayProg, "uTime"),
          scroll: ctx.getUniformLocation(rayProg, "uScroll"),
          aspect: ctx.getUniformLocation(rayProg, "uAspect"),
        };
      },
      render: (ctx, w, h, elapsed, _dt, activeTier) => {
        if (!TIER_CONFIGS[activeTier].godRays || !rayProg || !rayUniforms || !rayVao) return;
        const dpr = Math.min(window.devicePixelRatio || 1, TIER_CONFIGS[activeTier].maxDpr);
        const clip = computeScissor(getHeroElement(), h, dpr);
        if (!clip && getHeroElement()) return;
        ctx.viewport(0, 0, w, h);
        if (clip) {
          ctx.enable(ctx.SCISSOR_TEST);
          ctx.scissor(0, Math.max(0, clip.vy), w, Math.min(h, clip.vh + Math.min(0, clip.vy)));
        }
        ctx.disable(ctx.BLEND);
        ctx.useProgram(rayProg);
        ctx.bindVertexArray(rayVao);
        ctx.uniform1f(rayUniforms.time, elapsed);
        ctx.uniform1f(rayUniforms.scroll, scrollProgressRef.current);
        ctx.uniform1f(rayUniforms.aspect, w / Math.max(h, 1));
        ctx.drawArrays(ctx.TRIANGLES, 0, 3);
        ctx.bindVertexArray(null);
        if (clip) ctx.disable(ctx.SCISSOR_TEST);
      },
      dispose: (ctx) => {
        if (rayVao) ctx.deleteVertexArray(rayVao);
        if (rayProg) ctx.deleteProgram(rayProg);
        rayVao = null;
        rayProg = null;
      },
    };

    // >>> Task 1: E1 Curl-Noise Particle Wave (clipped strictly to hero section)
    let partProg: WebGLProgram | null = null;
    let partVao: WebGLVertexArrayObject | null = null;
    let partVbo: WebGLBuffer | null = null;
    let partUniforms: {
      time: WebGLUniformLocation | null;
      scroll: WebGLUniformLocation | null;
      aspect: WebGLUniformLocation | null;
      dpr: WebGLUniformLocation | null;
      pointer: WebGLUniformLocation | null;
      pointerActive: WebGLUniformLocation | null;
    } | null = null;

    const particlesTask: RenderTask = {
      id: "hero-curl-particles",
      order: 1,
      isVisible: isHeroInViewport,
      init: (ctx) => {
        partProg = linkProgram(ctx, PARTICLE_VERT, PARTICLE_FRAG);
        if (!partProg) return;
        const seeds = buildParticleSeeds();
        partVao = ctx.createVertexArray();
        partVbo = ctx.createBuffer();
        ctx.bindVertexArray(partVao);
        ctx.bindBuffer(ctx.ARRAY_BUFFER, partVbo);
        ctx.bufferData(ctx.ARRAY_BUFFER, seeds, ctx.STATIC_DRAW);
        ctx.enableVertexAttribArray(0);
        ctx.vertexAttribPointer(0, 4, ctx.FLOAT, false, 16, 0);
        ctx.bindVertexArray(null);
        partUniforms = {
          time: ctx.getUniformLocation(partProg, "uTime"),
          scroll: ctx.getUniformLocation(partProg, "uScroll"),
          aspect: ctx.getUniformLocation(partProg, "uAspect"),
          dpr: ctx.getUniformLocation(partProg, "uDpr"),
          pointer: ctx.getUniformLocation(partProg, "uPointer"),
          pointerActive: ctx.getUniformLocation(partProg, "uPointerActive"),
        };
      },
      render: (ctx, w, h, elapsed, dt, activeTier) => {
        if (!partProg || !partVao || !partUniforms) return;
        const dpr = Math.min(window.devicePixelRatio || 1, TIER_CONFIGS[activeTier].maxDpr);
        const clip = computeScissor(getHeroElement(), h, dpr);
        if (!clip && getHeroElement()) return;

        // Smooth pointer damping inside render tick (no React state)
        const lerp = 1.0 - Math.exp(-8.0 * dt);
        pointerSmoothRef.current.x += (pointerTargetRef.current.x - pointerSmoothRef.current.x) * lerp;
        pointerSmoothRef.current.y += (pointerTargetRef.current.y - pointerSmoothRef.current.y) * lerp;
        pointerSmoothRef.current.active +=
          (pointerTargetRef.current.active - pointerSmoothRef.current.active) * lerp;

        const scrollVal = Math.max(0, Math.min(1, scrollProgressRef.current));
        const labelAlpha = Math.max(0, Math.min(1, (scrollVal - 0.68) / 0.22));
        if (labelPricingRef?.current) {
          labelPricingRef.current.style.opacity = labelAlpha.toFixed(3);
        }
        if (labelRankingRef?.current) {
          labelRankingRef.current.style.opacity = labelAlpha.toFixed(3);
        }

        const count = activeTier === "high" ? MAX_PARTICLES : LOW_PARTICLES;

        ctx.viewport(0, 0, w, h);
        if (clip) {
          ctx.enable(ctx.SCISSOR_TEST);
          ctx.scissor(0, Math.max(0, clip.vy), w, Math.min(h, clip.vh + Math.min(0, clip.vy)));
        }
        ctx.enable(ctx.BLEND);
        ctx.blendFunc(ctx.SRC_ALPHA, ctx.ONE);
        ctx.useProgram(partProg);
        ctx.bindVertexArray(partVao);
        ctx.uniform1f(partUniforms.time, elapsed);
        ctx.uniform1f(partUniforms.scroll, scrollVal);
        ctx.uniform1f(partUniforms.aspect, w / Math.max(h, 1));
        ctx.uniform1f(partUniforms.dpr, dpr);
        ctx.uniform2f(partUniforms.pointer, pointerSmoothRef.current.x, pointerSmoothRef.current.y);
        ctx.uniform1f(partUniforms.pointerActive, pointerSmoothRef.current.active);
        ctx.drawArrays(ctx.POINTS, 0, count);
        ctx.bindVertexArray(null);
        ctx.disable(ctx.BLEND);
        if (clip) ctx.disable(ctx.SCISSOR_TEST);
      },
      dispose: (ctx) => {
        if (partVbo) ctx.deleteBuffer(partVbo);
        if (partVao) ctx.deleteVertexArray(partVao);
        if (partProg) ctx.deleteProgram(partProg);
        partVbo = null;
        partVao = null;
        partProg = null;
      },
    };

    // >>> Task 2: E9 Domain-Warped Cards (shared low-res FBO -> upscaled SDF quad)
    let warpProg: WebGLProgram | null = null;
    let warpBlitProg: WebGLProgram | null = null;
    let warpVao: WebGLVertexArrayObject | null = null;
    let warpFbo: WebGLFramebuffer | null = null;
    let warpTex: WebGLTexture | null = null;
    let warpTimeLoc: WebGLUniformLocation | null = null;
    let warpToneLoc: WebGLUniformLocation | null = null;
    let blitTexLoc: WebGLUniformLocation | null = null;
    let blitSizeLoc: WebGLUniformLocation | null = null;
    let blitRadiusLoc: WebGLUniformLocation | null = null;

    const domainWarpTask: RenderTask = {
      id: "domain-warp-cards",
      order: 2,
      isVisible: () => {
        const list = getDomainWarpTargets();
        for (const t of list) {
          const el = t.getElement();
          if (!el) continue;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) {
            return true;
          }
        }
        return false;
      },
      init: (ctx) => {
        warpProg = linkProgram(ctx, WARP_VERT, WARP_FRAG);
        warpBlitProg = linkProgram(ctx, WARP_BLIT_VERT, WARP_BLIT_FRAG);
        if (!warpProg || !warpBlitProg) return;
        warpVao = ctx.createVertexArray();
        warpTimeLoc = ctx.getUniformLocation(warpProg, "uTime");
        warpToneLoc = ctx.getUniformLocation(warpProg, "uTone");
        blitTexLoc = ctx.getUniformLocation(warpBlitProg, "uTex");
        blitSizeLoc = ctx.getUniformLocation(warpBlitProg, "uSizePx");
        blitRadiusLoc = ctx.getUniformLocation(warpBlitProg, "uRadiusPx");

        // Low-resolution render target (160x120 linear-filtered upscale)
        warpTex = ctx.createTexture();
        ctx.bindTexture(ctx.TEXTURE_2D, warpTex);
        ctx.texImage2D(
          ctx.TEXTURE_2D,
          0,
          ctx.RGBA,
          WARP_FBO_W,
          WARP_FBO_H,
          0,
          ctx.RGBA,
          ctx.UNSIGNED_BYTE,
          null,
        );
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, ctx.LINEAR);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);
        warpFbo = ctx.createFramebuffer();
        ctx.bindFramebuffer(ctx.FRAMEBUFFER, warpFbo);
        ctx.framebufferTexture2D(
          ctx.FRAMEBUFFER,
          ctx.COLOR_ATTACHMENT0,
          ctx.TEXTURE_2D,
          warpTex,
          0,
        );
        ctx.bindFramebuffer(ctx.FRAMEBUFFER, null);
        ctx.bindTexture(ctx.TEXTURE_2D, null);
      },
      render: (ctx, w, h, elapsed, _dt, activeTier) => {
        if (!warpProg || !warpBlitProg || !warpVao || !warpFbo || !warpTex) return;
        const dpr = Math.min(window.devicePixelRatio || 1, TIER_CONFIGS[activeTier].maxDpr);
        const list = getDomainWarpTargets();
        if (list.length === 0) return;

        ctx.bindVertexArray(warpVao);
        for (const t of list) {
          const clip = computeScissor(t.getElement(), h, dpr);
          if (!clip) continue;

          // Pass 1: render domain-warped field into 160x120 FBO
          ctx.bindFramebuffer(ctx.FRAMEBUFFER, warpFbo);
          ctx.disable(ctx.SCISSOR_TEST);
          ctx.disable(ctx.BLEND);
          ctx.viewport(0, 0, WARP_FBO_W, WARP_FBO_H);
          ctx.useProgram(warpProg);
          ctx.uniform1f(warpTimeLoc, elapsed + (t.tone === "olive" ? 6.4 : 0.0));
          ctx.uniform1f(warpToneLoc, t.tone === "olive" ? 1.0 : 0.0);
          ctx.drawArrays(ctx.TRIANGLES, 0, 3);

          // Pass 2: upscale into card rect with anti-aliased SDF rounded corners
          ctx.bindFramebuffer(ctx.FRAMEBUFFER, null);
          ctx.viewport(clip.vx, clip.vy, clip.vw, clip.vh);
          ctx.enable(ctx.SCISSOR_TEST);
          ctx.scissor(
            clip.vx,
            Math.max(0, clip.vy),
            clip.vw,
            Math.max(0, clip.vh + Math.min(0, clip.vy)),
          );
          ctx.enable(ctx.BLEND);
          ctx.blendFunc(ctx.SRC_ALPHA, ctx.ONE_MINUS_SRC_ALPHA);
          ctx.useProgram(warpBlitProg);
          ctx.activeTexture(ctx.TEXTURE0);
          ctx.bindTexture(ctx.TEXTURE_2D, warpTex);
          ctx.uniform1i(blitTexLoc, 0);
          ctx.uniform2f(blitSizeLoc, clip.vw, clip.vh);
          ctx.uniform1f(blitRadiusLoc, t.radiusPx * dpr);
          ctx.drawArrays(ctx.TRIANGLES, 0, 3);
        }
        ctx.disable(ctx.BLEND);
        ctx.disable(ctx.SCISSOR_TEST);
        ctx.bindVertexArray(null);
        ctx.bindTexture(ctx.TEXTURE_2D, null);
        ctx.viewport(0, 0, w, h);
      },
      dispose: (ctx) => {
        if (warpFbo) ctx.deleteFramebuffer(warpFbo);
        if (warpTex) ctx.deleteTexture(warpTex);
        if (warpVao) ctx.deleteVertexArray(warpVao);
        if (warpProg) ctx.deleteProgram(warpProg);
        if (warpBlitProg) ctx.deleteProgram(warpBlitProg);
        warpFbo = null;
        warpTex = null;
        warpVao = null;
        warpProg = null;
        warpBlitProg = null;
      },
    };

    rendererManager.registerTask(godRaysTask);
    rendererManager.registerTask(particlesTask);
    rendererManager.registerTask(domainWarpTask);

    return () => {
      rendererManager.unregisterTask("domain-warp-cards");
      rendererManager.unregisterTask("hero-curl-particles");
      rendererManager.unregisterTask("hero-god-rays");
      rendererManager.disposeRoute(ROUTE_KEY);
    };
  }, [wantsWebGL, scrollProgressRef, labelPricingRef, labelRankingRef]);

  if (tier === "static" || contextLost) {
    return null;
  }

  return (
    <div aria-hidden="true" className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
      <canvas ref={canvasRef} className="block w-full h-full" />
      {/* Ribbon labels appear near scrollProgress >= 0.68 without React re-renders */}
      <span
        ref={(el) => {
          if (labelPricingRef) labelPricingRef.current = el;
        }}
        style={{ opacity: 0, top: "14.5%" }}
        className="absolute left-5 sm:left-10 font-mono-tabular text-xs tracking-wide text-[var(--amber)]"
      >
        pricing
      </span>
      <span
        ref={(el) => {
          if (labelRankingRef) labelRankingRef.current = el;
        }}
        style={{ opacity: 0, top: "24%" }}
        className="absolute left-5 sm:left-10 font-mono-tabular text-xs tracking-wide text-[var(--lime)]"
      >
        ranking
      </span>
    </div>
  );
}
