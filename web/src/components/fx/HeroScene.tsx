import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { TIER_CONFIGS, type QualityTier } from "../../lib/quality";
import { rendererManager, type RenderTask } from "../../lib/rendererManager";
import { getHeroElement } from "./domainWarpRegistry";
import { createDomainWarpTask } from "./domainWarpTask";

// >>> HeroScene (E1 curl-noise particle wave + E6 god rays + E9 domain-warp cards)
// Single raw WebGL2 context managed by rendererManager on "/" (no Three.js).
// Scroll progress is read from an external mutable ref updated by GSAP
// ScrollTrigger so scrolling triggers zero React re-renders.

const MAX_PARTICLES = TIER_CONFIGS.high.particleCount; // 40,000
const LOW_PARTICLES = TIER_CONFIGS.low.particleCount; // 12,000
const ROUTE_KEY = "/";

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
uniform vec4 uHeroRect; // x: left px, y: bottom px (GL), z: width px, w: height px

// Exact 140deg CSS linear-gradient color interpolation
vec3 sampleHeroGradient(vec2 heroPx, vec2 heroSize) {
  float rad = 140.0 * 3.14159265 / 180.0;
  vec2 dir = vec2(sin(rad), -cos(rad)); // CSS x right, y down
  float halfLen = 0.5 * (abs(dir.x) * heroSize.x + abs(dir.y) * heroSize.y);
  vec2 c = heroSize * 0.5;
  float proj = dot(heroPx - c, dir);
  float t = clamp((proj + halfLen) / max(2.0 * halfLen, 1.0), 0.0, 1.0);

  vec3 steel = vec3(0.165, 0.282, 0.400); // #2A4866
  vec3 blue  = vec3(0.078, 0.137, 0.239); // #14233D
  vec3 aqua  = vec3(0.051, 0.247, 0.278); // #0D3F47
  vec3 base  = vec3(0.027, 0.031, 0.043); // #07080B

  vec3 g = mix(steel, blue, smoothstep(0.0, 0.38, t));
  g = mix(g, aqua, smoothstep(0.38, 0.74, t));
  g = mix(g, base, smoothstep(0.74, 1.0, t));

  // Overlay: linear-gradient(180deg, transparent 72%, var(--page-base) 100%)
  float yDown = clamp(heroPx.y / max(heroSize.y, 1.0), 0.0, 1.0);
  float vertFade = smoothstep(0.72, 1.0, yDown);
  return mix(g, base, vertFade);
}

void main() {
  vec3 base = vec3(0.027, 0.031, 0.043); // #07080B

  vec2 heroSize = max(uHeroRect.zw, vec2(1.0));
  vec2 heroPx = vec2(
    gl_FragCoord.x - uHeroRect.x,
    (uHeroRect.y + uHeroRect.w) - gl_FragCoord.y // CSS y down from hero top
  );
  vec3 col = sampleHeroGradient(heroPx, heroSize);

  vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);

  // E6 God Rays: sharpened sine beams, capped at <= 18% opacity (shape/opacity/movement/timing unchanged)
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

  // Only hue changed from violet to cool ice blue #B9DCEB at identical alpha/opacity
  vec3 rayColor = mix(vec3(0.725, 0.863, 0.922), vec3(0.95, 0.72, 0.32), smoothstep(0.25, 0.85, vUv.x * 0.5 + (1.0 - vUv.y) * 0.5));
  col += rayColor * rayOpacity;

  // Seamless fade into #07080B across the bottom 28% of the hero section (zero seam)
  float heroYFromBottom = clamp((gl_FragCoord.y - uHeroRect.y) / heroSize.y, 0.0, 1.0);
  float bottomFade = smoothstep(0.0, 0.28, heroYFromBottom);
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
uniform vec2 uHeroFade; // x: hero bottom y (NDC), y: hero fade span (NDC)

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

  // --- Curl-noise transition (peaks mid-scroll, broad swirl before settling) ---
  float s = clamp(uScroll, 0.0, 1.0);
  float ribbonMix = smoothstep(0.24, 0.90, s);
  vec2 basePos = mix(wavePos, ribbonPos, ribbonMix);

  float swirlEnv = sin(s * 3.14159265);
  float curlStrength = swirlEnv * swirlEnv * 0.22 + swirlEnv * 0.28;
  vec2 c1 = curl2(basePos * 1.15 + vec2(lane * 1.7, -lane * 1.3), uTime * 0.7 + s * 4.8);
  vec2 c2 = curl2(basePos * 2.4 + c1 * 0.45, -uTime * 0.5 + s * 3.2);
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
  // Soft fade at bottom edge of hero and viewport so particles never hit a hard seam
  float viewBottomFade = smoothstep(-1.02, -0.78, pos.y);
  float heroBottomFade = smoothstep(uHeroFade.x, uHeroFade.x + uHeroFade.y, pos.y);
  vAlpha = clamp(baseAlpha * mix(depthFade * 1.5, 1.0, ribbonMix) * edgeFade * centerQuiet * viewBottomFade * heroBottomFade, 0.0, 0.90);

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
  onFallbackChange?: (useFallback: boolean) => void;
}

export default function HeroScene({
  scrollProgressRef,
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
      heroRect: WebGLUniformLocation | null;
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
          heroRect: ctx.getUniformLocation(rayProg, "uHeroRect"),
        };
      },
      render: (ctx, w, h, elapsed, _dt, activeTier) => {
        if (!TIER_CONFIGS[activeTier].godRays || !rayProg || !rayUniforms || !rayVao) return;
        const dpr = Math.min(window.devicePixelRatio || 1, TIER_CONFIGS[activeTier].maxDpr);
        const hero = getHeroElement();
        const clip = computeScissor(hero, h, dpr);
        if (!clip && hero) return;
        ctx.viewport(0, 0, w, h);
        // Clear full canvas to #07080B so scrolled region outside hero rect stays seamless
        ctx.clearColor(0.027, 0.031, 0.043, 1.0);
        ctx.clear(ctx.COLOR_BUFFER_BIT);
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
        if (clip) {
          ctx.uniform4f(
            rayUniforms.heroRect,
            clip.r.left * dpr,
            clip.vy,
            clip.r.width * dpr,
            clip.r.height * dpr,
          );
        } else {
          ctx.uniform4f(rayUniforms.heroRect, 0, 0, w, h);
        }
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
      heroFade: WebGLUniformLocation | null;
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
          heroFade: ctx.getUniformLocation(partProg, "uHeroFade"),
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
        const count = activeTier === "high" ? MAX_PARTICLES : LOW_PARTICLES;

        // Convert hero bottom pixel (GL) into NDC so particles fade seamlessly into #07080B
        const heroBottomNdc = clip ? (clip.vy / Math.max(h, 1)) * 2.0 - 1.0 : -1.0;
        const heroFadeSpanNdc = 0.28;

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
        ctx.uniform2f(partUniforms.heroFade, heroBottomNdc, heroFadeSpanNdc);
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

    // >>> Task -1: E9 Domain-Warped Cards (shared module covering all 6 tones)
    const domainWarpTask = createDomainWarpTask({
      id: "domain-warp-cards",
      clearColor: [0.027, 0.031, 0.043, 1.0],
      clearAfter: true,
    });

    rendererManager.registerTask(godRaysTask);
    rendererManager.registerTask(particlesTask);
    rendererManager.registerTask(domainWarpTask);

    return () => {
      rendererManager.unregisterTask("domain-warp-cards");
      rendererManager.unregisterTask("hero-curl-particles");
      rendererManager.unregisterTask("hero-god-rays");
      rendererManager.disposeRoute(ROUTE_KEY);
    };
  }, [wantsWebGL, scrollProgressRef]);

  if (tier === "static" || contextLost) {
    return null;
  }

  return (
    <div aria-hidden="true" className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
