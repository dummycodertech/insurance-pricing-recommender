import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { TIER_CONFIGS, type QualityTier } from "../../lib/quality";
import { rendererManager, type RenderTask } from "../../lib/rendererManager";

// >>> HeroScene (E1 curl-noise particle wave + E6 god rays)
// Single raw WebGL2 context managed by rendererManager (no Three.js).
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
  vec2 wavePos = vec2(wx * persp / max(uAspect * 0.56, 0.55), wy * persp * 1.25 + 0.04);

  // Normalized crest height for ref-3 color mapping
  float crest = clamp((h1 + h2 + h3) * flank * 1.35 + 0.48, 0.0, 1.0);

  // --- Settled state (uScroll = 1): two non-touching parallel ribbons ---
  // Both sit in the upper open sky above the rising dashboard console.
  // Pricing (lane 0) upper amber ribbon; Ranking (lane 1) lower lime ribbon.
  float spread = (rnd - 0.5) * 0.020;
  float ribbonWaveA = sin(u * 2.9 + uTime * 0.55) * 0.018 + cos(u * 5.2 - uTime * 0.3) * 0.006;
  float ribbonWaveB = sin(u * 2.6 - uTime * 0.48 + 1.2) * 0.018 + cos(u * 4.9 + uTime * 0.26) * 0.006;
  float targetY = mix(0.64 + ribbonWaveA, 0.44 + ribbonWaveB, lane) + spread;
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

// >>> Static SVG fallback (used for static tier, reduced motion, or context loss)
function StaticRibbonsFallback() {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden pointer-events-none"
      style={{
        background:
          "radial-gradient(65% 50% at 50% 24%, rgba(59, 42, 122, 0.34), transparent 72%), #07080B",
      }}
    >
      <svg
        viewBox="0 0 1440 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full opacity-90"
      >
        <defs>
          <linearGradient id="staticAmber" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#D67A2F" stopOpacity="0.1" />
            <stop offset="30%" stopColor="#E79E05" stopOpacity="0.85" />
            <stop offset="70%" stopColor="#F4F1EA" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#D67A2F" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id="staticLime" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#6C7C28" stopOpacity="0.1" />
            <stop offset="30%" stopColor="#B9CC2F" stopOpacity="0.85" />
            <stop offset="70%" stopColor="#E6F099" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#6C7C28" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <path
          d="M 0 365 C 280 330, 520 392, 760 356 C 1020 322, 1240 374, 1440 352"
          fill="none"
          stroke="url(#staticAmber)"
          strokeWidth="3"
        />
        <path
          d="M 0 377 C 280 342, 520 404, 760 368 C 1020 334, 1240 386, 1440 364"
          fill="none"
          stroke="url(#staticAmber)"
          strokeWidth="1.5"
          strokeOpacity="0.45"
        />
        <path
          d="M 0 462 C 300 492, 540 432, 780 468 C 1040 502, 1260 444, 1440 466"
          fill="none"
          stroke="url(#staticLime)"
          strokeWidth="3"
        />
        <path
          d="M 0 474 C 300 504, 540 444, 780 480 C 1040 514, 1260 456, 1440 478"
          fill="none"
          stroke="url(#staticLime)"
          strokeWidth="1.5"
          strokeOpacity="0.45"
        />
        <text
          x="72"
          y="348"
          fill="#E79E05"
          fontSize="13"
          fontFamily="IBM Plex Mono, monospace"
          opacity="0.85"
        >
          pricing
        </text>
        <text
          x="72"
          y="448"
          fill="#B9CC2F"
          fontSize="13"
          fontFamily="IBM Plex Mono, monospace"
          opacity="0.85"
        >
          ranking
        </text>
      </svg>
    </div>
  );
}

export interface HeroSceneProps {
  scrollProgressRef: MutableRefObject<number>;
  labelPricingRef?: MutableRefObject<HTMLSpanElement | null>;
  labelRankingRef?: MutableRefObject<HTMLSpanElement | null>;
}

export default function HeroScene({
  scrollProgressRef,
  labelPricingRef,
  labelRankingRef,
}: HeroSceneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useRef(true);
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

  // Track visibility so rendering pauses off-screen
  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        visibleRef.current = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.01 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Pointer parallax / local particle push (fine pointers only)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const el = hostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2.0 - 1.0;
      const ny = 1.0 - ((e.clientY - rect.top) / rect.height) * 2.0;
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

  // Attach single WebGL2 context and register E6 + E1 tasks
  useEffect(() => {
    if (!wantsWebGL) {
      rendererManager.disposeRoute(ROUTE_KEY);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = rendererManager.attachCanvas(ROUTE_KEY, canvas);
    if (!gl) return;

    // >>> Task 0: E6 God Rays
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
      isVisible: () => visibleRef.current,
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
        ctx.disable(ctx.BLEND);
        ctx.useProgram(rayProg);
        ctx.bindVertexArray(rayVao);
        ctx.uniform1f(rayUniforms.time, elapsed);
        ctx.uniform1f(rayUniforms.scroll, scrollProgressRef.current);
        ctx.uniform1f(rayUniforms.aspect, w / Math.max(h, 1));
        ctx.drawArrays(ctx.TRIANGLES, 0, 3);
        ctx.bindVertexArray(null);
      },
      dispose: (ctx) => {
        if (rayVao) ctx.deleteVertexArray(rayVao);
        if (rayProg) ctx.deleteProgram(rayProg);
        rayVao = null;
        rayProg = null;
      },
    };

    // >>> Task 1: E1 Curl-Noise Particle Wave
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
      isVisible: () => visibleRef.current,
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
        const dpr = Math.min(window.devicePixelRatio || 1, TIER_CONFIGS[activeTier].maxDpr);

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

    rendererManager.registerTask(godRaysTask);
    rendererManager.registerTask(particlesTask);

    return () => {
      rendererManager.unregisterTask("hero-curl-particles");
      rendererManager.unregisterTask("hero-god-rays");
      rendererManager.disposeRoute(ROUTE_KEY);
    };
  }, [wantsWebGL, scrollProgressRef, labelPricingRef, labelRankingRef]);

  if (tier === "static" || contextLost) {
    return (
      <div ref={hostRef} className="absolute inset-0 pointer-events-none">
        <StaticRibbonsFallback />
      </div>
    );
  }

  return (
    <div ref={hostRef} aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
      <canvas ref={canvasRef} className="block w-full h-full" />
      {/* Ribbon labels appear near scrollProgress >= 0.68 without React re-renders */}
      <span
        ref={(el) => {
          if (labelPricingRef) labelPricingRef.current = el;
        }}
        style={{ opacity: 0, top: "16%" }}
        className="absolute left-5 sm:left-10 font-mono-tabular text-xs tracking-wide text-[var(--amber)]"
      >
        pricing
      </span>
      <span
        ref={(el) => {
          if (labelRankingRef) labelRankingRef.current = el;
        }}
        style={{ opacity: 0, top: "26%" }}
        className="absolute left-5 sm:left-10 font-mono-tabular text-xs tracking-wide text-[var(--lime)]"
      >
        ranking
      </span>
      {/* Bottom edge dissolves cleanly into #07080B */}
      <div
        className="absolute inset-x-0 bottom-0 h-32"
        style={{ background: "linear-gradient(to bottom, transparent, var(--bg))" }}
      />
    </div>
  );
}
