import type { RenderTask } from "../../lib/rendererManager";
import { getDomainWarpTargets, type DomainWarpTone } from "./domainWarpRegistry";

// >>> Shared E9 Domain-Warping WebGL2 RenderTask
// Renders each visible registered card's 160x120 liquid field into the route's
// single WebGL2 context (order: -1) and copies synchronously into the card's own
// in-DOM 2D <canvas> so scrolling has 0.00px lag and zero extra WebGL contexts.

export const WARP_W = 160;
export const WARP_H = 120;

const TONE_INDEX: Record<DomainWarpTone, number> = {
  amber: 0,
  copper: 1,
  olive: 2,
  moss: 3,
  slate: 4,
  twilight: 5,
  ocean: 6,
};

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
uniform int uTone; // 0 amber, 1 copper, 2 olive, 3 moss, 4 slate, 5 twilight, 6 ocean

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

vec3 blendPalette(vec3 cDark, vec3 cMid, vec3 cBright, vec3 cCream, float ridge, float caustic, float creamAmt) {
  vec3 col = mix(cDark, cMid, smoothstep(0.06, 0.46, ridge));
  col = mix(col, cBright, smoothstep(0.32, 0.72, ridge));
  col = mix(col, cCream, smoothstep(0.56, 0.96, caustic) * creamAmt);
  return col;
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

  vec3 col;
  if (uTone == 0) {
    // amber
    col = blendPalette(
      vec3(0.070, 0.024, 0.008),
      vec3(0.910, 0.420, 0.130),
      vec3(0.960, 0.650, 0.040),
      vec3(1.000, 0.945, 0.800),
      ridge, caustic, 0.78
    );
  } else if (uTone == 1) {
    // copper
    col = blendPalette(
      vec3(0.078, 0.027, 0.015),
      vec3(0.788, 0.322, 0.141),
      vec3(0.910, 0.573, 0.290),
      vec3(0.969, 0.839, 0.710),
      ridge, caustic, 0.66
    );
  } else if (uTone == 2) {
    // olive
    col = blendPalette(
      vec3(0.032, 0.052, 0.016),
      vec3(0.424, 0.541, 0.106),
      vec3(0.769, 0.859, 0.204),
      vec3(0.933, 0.961, 0.745),
      ridge, caustic, 0.72
    );
  } else if (uTone == 3) {
    // moss
    col = blendPalette(
      vec3(0.024, 0.051, 0.031),
      vec3(0.259, 0.427, 0.180),
      vec3(0.561, 0.710, 0.243),
      vec3(0.886, 0.941, 0.698),
      ridge, caustic, 0.64
    );
  } else if (uTone == 4) {
    // slate
    col = blendPalette(
      vec3(0.035, 0.047, 0.071),
      vec3(0.275, 0.337, 0.447),
      vec3(0.604, 0.659, 0.745),
      vec3(0.886, 0.918, 0.965),
      ridge, caustic, 0.56
    );
  } else if (uTone == 5) {
    // twilight
    col = blendPalette(
      vec3(0.031, 0.027, 0.059),
      vec3(0.231, 0.165, 0.478),
      vec3(0.447, 0.380, 0.722),
      vec3(0.812, 0.776, 0.961),
      ridge, caustic, 0.46
    );
  } else {
    // ocean (steel blue / ink navy / deep aqua — zero purple)
    col = blendPalette(
      vec3(0.027, 0.043, 0.071),
      vec3(0.051, 0.247, 0.278),
      vec3(0.165, 0.282, 0.400),
      vec3(0.725, 0.863, 0.922),
      ridge, caustic, 0.44
    );
  }

  float sheen = smoothstep(-0.25, 0.92, vUv.x * 0.62 + vUv.y * 0.62);
  col = mix(col * 0.82, col * 1.18, sheen);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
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

function linkProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram | null {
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

export function createDomainWarpTask(options?: {
  id?: string;
  clearColor?: [number, number, number, number];
  clearAfter?: boolean;
}): RenderTask {
  const id = options?.id ?? "domain-warp-cards";
  const clearColor = options?.clearColor ?? [0.027, 0.031, 0.043, 1.0];
  const clearAfter = options?.clearAfter ?? true;

  let warpProg: WebGLProgram | null = null;
  let warpVao: WebGLVertexArrayObject | null = null;
  let warpTimeLoc: WebGLUniformLocation | null = null;
  let warpToneLoc: WebGLUniformLocation | null = null;

  return {
    id,
    order: -1,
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
      if (!warpProg) return;
      warpVao = ctx.createVertexArray();
      warpTimeLoc = ctx.getUniformLocation(warpProg, "uTime");
      warpToneLoc = ctx.getUniformLocation(warpProg, "uTone");
    },
    render: (ctx, w, h, elapsed) => {
      if (!warpProg || !warpVao) return;
      const list = getDomainWarpTargets();
      if (list.length === 0) return;

      const srcW = Math.min(WARP_W, w);
      const srcH = Math.min(WARP_H, h);
      const srcY = Math.max(0, h - srcH);
      let drewAny = false;

      ctx.disable(ctx.DEPTH_TEST);
      ctx.depthMask(false);
      ctx.disable(ctx.SCISSOR_TEST);
      ctx.disable(ctx.BLEND);
      ctx.bindVertexArray(warpVao);
      ctx.useProgram(warpProg);
      ctx.viewport(0, 0, srcW, srcH);

      for (const t of list) {
        const el = t.getElement();
        const destCanvas = t.getCanvas();
        if (!el || !destCanvas) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= window.innerHeight) {
          continue;
        }
        const ctx2d = destCanvas.getContext("2d");
        if (!ctx2d) continue;

        ctx.uniform1f(warpTimeLoc, elapsed + t.phaseOffset);
        ctx.uniform1i(warpToneLoc, TONE_INDEX[t.tone]);
        ctx.drawArrays(ctx.TRIANGLES, 0, 3);
        ctx2d.drawImage(ctx.canvas, 0, srcY, srcW, srcH, 0, 0, WARP_W, WARP_H);
        drewAny = true;
      }

      ctx.bindVertexArray(null);
      ctx.depthMask(true);
      ctx.viewport(0, 0, w, h);
      if (drewAny && clearAfter) {
        ctx.clearColor(clearColor[0], clearColor[1], clearColor[2], clearColor[3]);
        ctx.clear(ctx.COLOR_BUFFER_BIT);
      }
    },
    dispose: (ctx) => {
      if (warpVao) ctx.deleteVertexArray(warpVao);
      if (warpProg) ctx.deleteProgram(warpProg);
      warpVao = null;
      warpProg = null;
    },
  };
}
