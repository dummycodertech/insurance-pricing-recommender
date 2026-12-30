import { useEffect, useRef, useState } from "react";
import { GlassCard } from "../Primitives";
import { TIER_CONFIGS, type QualityTier } from "../../lib/quality";
import { rendererManager, type RenderTask } from "../../lib/rendererManager";
import { createDomainWarpTask } from "./domainWarpTask";

// >>> E2 Holographic Shader Car (Kenney Car Kit CC0 sedan.glb, raw WebGL2)
// Band speed and warmth are driven strictly by the live frequency ratio
// (LightGBM / GLM): 1.00x is neutral, higher is warmer. Zero Three.js.

const ROUTE_KEY = "/pricing";
const GLB_URL = "/models/sedan.glb";

const CAR_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uMvp;
uniform mat4 uModel;
out vec3 vWorldPos;
out vec3 vWorldNormal;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(uModel) * aNormal);
  gl_Position = uMvp * vec4(aPos, 1.0);
}`;

const CAR_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNormal;
uniform float uTime;
uniform float uWarmth; // 0 = cool (<1.00x), 0.5 = neutral (1.00x), 1.0 = warm (>1.00x)
uniform float uBandsEnabled;
uniform vec3 uCamPos;
out vec4 fragColor;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  float ndv = abs(dot(N, V));
  float fresnel = pow(max(1.0 - ndv, 0.0001), 2.35);

  vec3 L = normalize(vec3(0.55, 0.85, 0.65));
  float diff = max(dot(N, L), 0.0);
  float rimTop = pow(max(N.y * 0.5 + 0.5, 0.0001), 1.5);

  float speed = mix(0.65, 2.8, uWarmth);
  float phase = (vWorldPos.z * 3.8 + vWorldPos.y * 2.4) - uTime * speed;
  float bandRaw = pow(max(sin(phase) * 0.5 + 0.5, 0.0001), 6.0);
  float band = bandRaw * uBandsEnabled;
  float fineScan = mix(1.0, 0.90 + 0.10 * sin(vWorldPos.y * 78.0 - uTime * speed * 1.4), uBandsEnabled);

  vec3 coolBase = vec3(0.24, 0.30, 0.42);
  vec3 neutralBase = vec3(0.36, 0.40, 0.48);
  vec3 warmBase = vec3(0.46, 0.24, 0.12);
  vec3 baseCol = uWarmth < 0.5
    ? mix(coolBase, neutralBase, uWarmth * 2.0)
    : mix(neutralBase, warmBase, (uWarmth - 0.5) * 2.0);

  vec3 coolBand = vec3(0.60, 0.72, 0.88);
  vec3 neutralBand = vec3(0.88, 0.90, 0.95);
  vec3 warmBand = vec3(0.96, 0.64, 0.08);
  vec3 bandCol = uWarmth < 0.5
    ? mix(coolBand, neutralBand, uWarmth * 2.0)
    : mix(neutralBand, warmBand, (uWarmth - 0.5) * 2.0);

  vec3 coolRim = vec3(0.62, 0.76, 0.96);
  vec3 neutralRim = vec3(0.94, 0.93, 0.90);
  vec3 warmRim = vec3(0.98, 0.50, 0.20);
  vec3 rimCol = uWarmth < 0.5
    ? mix(coolRim, neutralRim, uWarmth * 2.0)
    : mix(neutralRim, warmRim, (uWarmth - 0.5) * 2.0);

  vec3 col = baseCol * (0.34 + 0.52 * diff + 0.22 * rimTop) * fineScan;
  col += bandCol * band * (0.28 + 0.46 * (0.4 + 0.6 * uWarmth));
  col += rimCol * fresnel * (0.72 + 0.48 * band);

  vec3 dX = dFdx(vWorldPos);
  vec3 dY = dFdy(vWorldPos);
  vec3 flatN = normalize(cross(dX, dY));
  float crease = clamp(1.0 - abs(dot(N, flatN)), 0.0, 1.0);
  float edgeGlow = smoothstep(0.55, 0.95, fresnel);
  col += rimCol * (edgeGlow * 0.24 + crease * 0.16);

  float alpha = clamp(0.62 + 0.36 * fresnel + 0.22 * band, 0.0, 0.96);
  fragColor = vec4(col, alpha);
}`;

interface ParsedMesh {
  t: [number, number, number];
  pos: Float32Array;
  nrm: Float32Array;
  idx: Uint16Array | Uint32Array;
}

function parseGlb(buf: ArrayBuffer): ParsedMesh[] {
  const dv = new DataView(buf);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen))) as {
    nodes: Array<{ mesh: number; translation?: [number, number, number] }>;
    meshes: Array<{
      primitives: Array<{ attributes: { POSITION: number; NORMAL: number }; indices: number }>;
    }>;
    accessors: Array<{ bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }>;
    bufferViews: Array<{ byteOffset?: number }>;
  };
  const binStart = 20 + jsonLen + 8;

  const readAccessor = (accIdx: number) => {
    const acc = json.accessors[accIdx]!;
    const bv = json.bufferViews[acc.bufferView]!;
    const off = binStart + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const comp = acc.type === "VEC3" ? 3 : acc.type === "VEC2" ? 2 : 1;
    const n = acc.count * comp;
    if (acc.componentType === 5126) return new Float32Array(buf.slice(off, off + n * 4));
    if (acc.componentType === 5123) return new Uint16Array(buf.slice(off, off + n * 2));
    return new Uint32Array(buf.slice(off, off + n * 4));
  };

  return json.nodes.map((node) => {
    const p = json.meshes[node.mesh]!.primitives[0]!;
    return {
      t: node.translation ?? [0, 0, 0],
      pos: readAccessor(p.attributes.POSITION) as Float32Array,
      nrm: readAccessor(p.attributes.NORMAL) as Float32Array,
      idx: readAccessor(p.indices) as Uint16Array | Uint32Array,
    };
  });
}

function mat4Mul(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[r]! * b[c * 4]! +
        a[4 + r]! * b[c * 4 + 1]! +
        a[8 + r]! * b[c * 4 + 2]! +
        a[12 + r]! * b[c * 4 + 3]!;
    }
  }
  return o;
}

function mat4Perspective(fov: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

function mat4LookAt(eye: number[], target: number[], up: number[]): Float32Array {
  let zx = eye[0]! - target[0]!;
  let zy = eye[1]! - target[1]!;
  let zz = eye[2]! - target[2]!;
  const zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl;
  zy /= zl;
  zz /= zl;
  let xx = up[1]! * zz - up[2]! * zy;
  let xy = up[2]! * zx - up[0]! * zz;
  let xz = up[0]! * zy - up[1]! * zx;
  const xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl;
  xy /= xl;
  xz /= xl;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0]! + xy * eye[1]! + xz * eye[2]!),
    -(yx * eye[0]! + yy * eye[1]! + yz * eye[2]!),
    -(zx * eye[0]! + zy * eye[1]! + zz * eye[2]!),
    1,
  ]);
}

function mat4RotYTranslate(angle: number, tx: number, ty: number, tz: number): Float32Array {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const rot = new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  const tr = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1]);
  return mat4Mul(rot, tr);
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function ratioToWarmth(freqRatio: number | null): number {
  if (freqRatio === null || !Number.isFinite(freqRatio) || freqRatio <= 0) return 0.5;
  // Symmetric log mapping: ~0.65x -> 0.0 (cool), 1.00x -> 0.5 (neutral), ~1.55x -> 1.0 (warm)
  const w = 0.5 + Math.log(freqRatio) / (2 * Math.log(1.55));
  return Math.max(0, Math.min(1, w));
}

// Flat outline SVG fallback (static tier, reduced motion, context loss, fetch error)
export function HoloCarFallback({ freqRatio }: { freqRatio: number | null }) {
  const warmth = ratioToWarmth(freqRatio);
  const stroke = warmth > 0.58 ? "#E79E05" : warmth < 0.42 ? "#9AA3B5" : "#F4F1EA";
  return (
    <div className="flex items-center justify-center h-[168px] w-full rounded-[12px] bg-[#0B0D12]">
      <svg viewBox="0 0 280 110" className="w-56 h-24" role="img" aria-label="Sedan outline indicator">
        <path
          d="M28 72 L46 72 L66 42 Q76 30 94 30 L176 30 Q196 30 208 46 L236 52 Q252 56 252 72 L240 72"
          fill="none"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M92 72 L184 72" stroke={stroke} strokeWidth="2" />
        <path d="M74 48 L128 48 L128 34 M136 34 L136 48 L196 48" fill="none" stroke={stroke} strokeWidth="1.2" opacity="0.55" />
        <circle cx="70" cy="74" r="15" fill="#0B0D12" stroke={stroke} strokeWidth="2" />
        <circle cx="210" cy="74" r="15" fill="#0B0D12" stroke={stroke} strokeWidth="2" />
        <circle cx="70" cy="74" r="6" fill="none" stroke={stroke} strokeWidth="1.2" opacity="0.6" />
        <circle cx="210" cy="74" r="6" fill="none" stroke={stroke} strokeWidth="1.2" opacity="0.6" />
      </svg>
    </div>
  );
}

export default function HoloCar({ freqRatio }: { freqRatio: number | null }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useRef(true);
  const warmthTargetRef = useRef(ratioToWarmth(freqRatio));
  const warmthSmoothRef = useRef(ratioToWarmth(freqRatio));
  const hasSeededWarmthRef = useRef(freqRatio !== null);
  const [tier, setTier] = useState<QualityTier>(() => rendererManager.getTier());
  const [contextLost, setContextLost] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    const next = ratioToWarmth(freqRatio);
    warmthTargetRef.current = next;
    // Snap immediately on the first live quote (ease only between subsequent quotes)
    if (!hasSeededWarmthRef.current && freqRatio !== null) {
      warmthSmoothRef.current = next;
      hasSeededWarmthRef.current = true;
    }
  }, [freqRatio]);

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

  const wantsWebGL = tier !== "static" && !loadFailed;

  useEffect(() => {
    if (!wantsWebGL) {
      rendererManager.disposeRoute(ROUTE_KEY);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = rendererManager.attachCanvas(ROUTE_KEY, canvas, {
      depth: true,
      antialias: true,
      clearColor: [0.043, 0.051, 0.071, 1.0], // #0B0D12
    });
    if (!gl) return;

    let cancelled = false;
    let prog: WebGLProgram | null = null;
    let gpuMeshes: Array<{
      vao: WebGLVertexArrayObject;
      buffers: WebGLBuffer[];
      count: number;
      idxType: number;
      t: [number, number, number];
    }> = [];
    let uMvp: WebGLUniformLocation | null = null;
    let uModel: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uWarmth: WebGLUniformLocation | null = null;
    let uBands: WebGLUniformLocation | null = null;
    let uCam: WebGLUniformLocation | null = null;
    let pendingMeshes: ParsedMesh[] | null = null;

    const uploadMeshes = (ctx: WebGL2RenderingContext, parsed: ParsedMesh[]) => {
      gpuMeshes = parsed.map((m) => {
        const vao = ctx.createVertexArray()!;
        ctx.bindVertexArray(vao);
        const vp = ctx.createBuffer()!;
        ctx.bindBuffer(ctx.ARRAY_BUFFER, vp);
        ctx.bufferData(ctx.ARRAY_BUFFER, m.pos, ctx.STATIC_DRAW);
        ctx.enableVertexAttribArray(0);
        ctx.vertexAttribPointer(0, 3, ctx.FLOAT, false, 0, 0);
        const vn = ctx.createBuffer()!;
        ctx.bindBuffer(ctx.ARRAY_BUFFER, vn);
        ctx.bufferData(ctx.ARRAY_BUFFER, m.nrm, ctx.STATIC_DRAW);
        ctx.enableVertexAttribArray(1);
        ctx.vertexAttribPointer(1, 3, ctx.FLOAT, false, 0, 0);
        const vi = ctx.createBuffer()!;
        ctx.bindBuffer(ctx.ELEMENT_ARRAY_BUFFER, vi);
        ctx.bufferData(ctx.ELEMENT_ARRAY_BUFFER, m.idx, ctx.STATIC_DRAW);
        ctx.bindVertexArray(null);
        return {
          vao,
          buffers: [vp, vn, vi],
          count: m.idx.length,
          idxType: m.idx instanceof Uint32Array ? ctx.UNSIGNED_INT : ctx.UNSIGNED_SHORT,
          t: m.t,
        };
      });
    };

    const task: RenderTask = {
      id: "pricing-holo-car",
      order: 0,
      isVisible: () => visibleRef.current,
      init: (ctx) => {
        const vs = compileShader(ctx, ctx.VERTEX_SHADER, CAR_VERT);
        const fs = compileShader(ctx, ctx.FRAGMENT_SHADER, CAR_FRAG);
        if (!vs || !fs) return;
        prog = ctx.createProgram();
        if (!prog) return;
        ctx.attachShader(prog, vs);
        ctx.attachShader(prog, fs);
        ctx.linkProgram(prog);
        ctx.deleteShader(vs);
        ctx.deleteShader(fs);
        if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) {
          ctx.deleteProgram(prog);
          prog = null;
          return;
        }
        uMvp = ctx.getUniformLocation(prog, "uMvp");
        uModel = ctx.getUniformLocation(prog, "uModel");
        uTime = ctx.getUniformLocation(prog, "uTime");
        uWarmth = ctx.getUniformLocation(prog, "uWarmth");
        uBands = ctx.getUniformLocation(prog, "uBandsEnabled");
        uCam = ctx.getUniformLocation(prog, "uCamPos");
        if (pendingMeshes) uploadMeshes(ctx, pendingMeshes);
      },
      render: (ctx, w, h, elapsed, dt, activeTier) => {
        if (!prog || gpuMeshes.length === 0) return;
        const lerp = 1.0 - Math.exp(-4.5 * dt);
        warmthSmoothRef.current += (warmthTargetRef.current - warmthSmoothRef.current) * lerp;

        const eye = [0.0, 1.38, 4.35];
        const proj = mat4Perspective(0.54, w / Math.max(h, 1), 0.1, 20);
        const view = mat4LookAt(eye, [0.0, 0.62, 0.0], [0, 1, 0]);
        const vpMat = mat4Mul(proj, view);
        const yaw = -0.78 + Math.sin(elapsed * 0.42) * 0.14;

        ctx.viewport(0, 0, w, h);
        ctx.enable(ctx.DEPTH_TEST);
        ctx.useProgram(prog);
        ctx.uniform1f(uTime, elapsed);
        ctx.uniform1f(uWarmth, warmthSmoothRef.current);
        ctx.uniform1f(uBands, TIER_CONFIGS[activeTier].holoBands ? 1.0 : 0.0);
        ctx.uniform3f(uCam, eye[0]!, eye[1]!, eye[2]!);

        // Pass 1: depth prepass so interior wheels never bleed through the hood
        ctx.disable(ctx.BLEND);
        ctx.depthMask(true);
        ctx.depthFunc(ctx.LESS);
        ctx.colorMask(false, false, false, false);
        for (const m of gpuMeshes) {
          const model = mat4RotYTranslate(yaw, m.t[0], m.t[1], m.t[2]);
          ctx.uniformMatrix4fv(uModel, false, model);
          ctx.uniformMatrix4fv(uMvp, false, mat4Mul(vpMat, model));
          ctx.bindVertexArray(m.vao);
          ctx.drawElements(ctx.TRIANGLES, m.count, m.idxType, 0);
        }

        // Pass 2: holographic fresnel + traveling color bands
        ctx.colorMask(true, true, true, true);
        ctx.depthMask(false);
        ctx.depthFunc(ctx.LEQUAL);
        ctx.enable(ctx.BLEND);
        ctx.blendFunc(ctx.SRC_ALPHA, ctx.ONE_MINUS_SRC_ALPHA);
        for (const m of gpuMeshes) {
          const model = mat4RotYTranslate(yaw, m.t[0], m.t[1], m.t[2]);
          ctx.uniformMatrix4fv(uModel, false, model);
          ctx.uniformMatrix4fv(uMvp, false, mat4Mul(vpMat, model));
          ctx.bindVertexArray(m.vao);
          ctx.drawElements(ctx.TRIANGLES, m.count, m.idxType, 0);
        }
        ctx.depthMask(true);
        ctx.disable(ctx.BLEND);
        ctx.disable(ctx.DEPTH_TEST);
        ctx.bindVertexArray(null);
      },
      dispose: (ctx) => {
        for (const m of gpuMeshes) {
          for (const buf of m.buffers) ctx.deleteBuffer(buf);
          ctx.deleteVertexArray(m.vao);
        }
        gpuMeshes = [];
        if (prog) ctx.deleteProgram(prog);
        prog = null;
      },
    };

    const warpTask = createDomainWarpTask({
      id: "pricing-domain-warp-cards",
      clearColor: [0.043, 0.051, 0.071, 1.0],
      clearAfter: true,
    });
    rendererManager.registerTask(warpTask);
    rendererManager.registerTask(task);

    fetch(GLB_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (cancelled) return;
        pendingMeshes = parseGlb(buf);
        uploadMeshes(gl, pendingMeshes);
        rendererManager.requestFrame();
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });

    return () => {
      cancelled = true;
      rendererManager.unregisterTask("pricing-domain-warp-cards");
      rendererManager.unregisterTask("pricing-holo-car");
      rendererManager.disposeRoute(ROUTE_KEY);
    };
  }, [wantsWebGL]);

  const useFallback = tier === "static" || contextLost || loadFailed;

  return (
    <div ref={hostRef}>
      <GlassCard tone="copper" intensity="workspace" innerClassName="p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#E4E0D8]/90">Frequency ratio indicator (LightGBM / GLM)</span>
          <span className="font-mono-tabular text-[#FFF1CC]">
            {freqRatio !== null ? `${freqRatio.toFixed(4)}x` : "—"}
          </span>
        </div>

        {useFallback ? (
          <HoloCarFallback freqRatio={freqRatio} />
        ) : (
          <div className="relative h-[168px] w-full overflow-hidden rounded-[12px] border border-white/[0.10] bg-[#0B0D12]">
            <canvas ref={canvasRef} className="block w-full h-full" />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#E4E0D8]/80">
          <span>Band speed and warmth follow the live frequency ratio (1.00x neutral, higher is warmer).</span>
          <span className="shrink-0">Kenney Car Kit · CC0 1.0</span>
        </div>
      </GlassCard>
    </div>
  );
}
