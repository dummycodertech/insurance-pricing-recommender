import { useEffect, useRef, useState } from "react";

// >>> Route-scoped shader color palettes (linear RGB in [0, 1])
interface RoutePalette {
  left: [number, number, number];
  right: [number, number, number];
  accentLeft: [number, number, number];
  accentRight: [number, number, number];
  centerDim: number;
  intensity: number;
}

function getPaletteForPath(pathname: string): RoutePalette {
  if (pathname.startsWith("/pricing")) {
    return {
      left: [0.85, 0.36, 0.12],
      right: [0.42, 0.11, 0.08],
      accentLeft: [0.95, 0.72, 0.42],
      accentRight: [0.91, 0.42, 0.17],
      centerDim: 0.0,
      intensity: 0.25,
    };
  }
  if (pathname.startsWith("/recommender")) {
    return {
      left: [0.68, 0.76, 0.20],
      right: [0.18, 0.23, 0.07],
      accentLeft: [0.90, 0.94, 0.60],
      accentRight: [0.77, 0.85, 0.26],
      centerDim: 0.0,
      intensity: 0.23,
    };
  }
  if (pathname.startsWith("/audit")) {
    return {
      left: [0.34, 0.38, 0.45],
      right: [0.22, 0.25, 0.30],
      accentLeft: [0.58, 0.64, 0.72],
      accentRight: [0.38, 0.42, 0.49],
      centerDim: 0.15,
      intensity: 0.16,
    };
  }
  // Default Overview (/): split Ember left + Olive right with dark center divide
  return {
    left: [0.85, 0.36, 0.12],
    right: [0.71, 0.78, 0.22],
    accentLeft: [0.95, 0.74, 0.46],
    accentRight: [0.86, 0.92, 0.54],
    centerDim: 0.68,
    intensity: 0.26,
  };
}

const VERT_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uMouse;
uniform vec3 uColorLeft;
uniform vec3 uColorRight;
uniform vec3 uAccentLeft;
uniform vec3 uAccentRight;
uniform float uCenterDim;
uniform float uIntensity;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    value += amp * noise(p);
    p = rot * p * 2.02;
    amp *= 0.5;
  }
  return value;
}

void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * aspect;
  p += (uMouse - 0.5) * vec2(0.10, 0.07);

  // Domain-warped fBM atmospheric currents
  float t = uTime * 0.085;
  vec2 q = vec2(
    fbm(p * 1.45 + vec2(t * 0.7, t * 0.3)),
    fbm(p * 1.45 + vec2(5.2 - t * 0.4, 1.3 + t * 0.5))
  );
  vec2 r = vec2(
    fbm(p * 1.7 + 1.8 * q + vec2(1.7, 9.2) + t * 0.35),
    fbm(p * 1.7 + 1.8 * q + vec2(8.3, 2.8) - t * 0.28)
  );
  float f = fbm(p * 1.65 + 1.4 * r);

  // Vertical horizon weighting (strongest in upper 60%, fades to deep obsidian below)
  float horizon = smoothstep(-0.20, 0.96, uv.y) * smoothstep(1.18, 0.35, uv.y);
  float upperGlow = smoothstep(0.12, 1.0, uv.y);

  // Horizontal split blend + optional center obsidian divide on /
  float side = smoothstep(0.32, 0.68, uv.x + (q.x - 0.5) * 0.08);
  vec3 baseHue = mix(uColorLeft, uColorRight, side);
  vec3 accentHue = mix(uAccentLeft, uAccentRight, side);
  vec3 fieldColor = mix(baseHue, accentHue, smoothstep(0.38, 0.85, f));

  float centerGap = mix(1.0, smoothstep(0.02, 0.24, abs(uv.x - 0.5)), uCenterDim);

  // Base obsidian canvas (#070808)
  vec3 col = vec3(0.027, 0.031, 0.031);
  col += fieldColor * (0.28 + 0.72 * f) * (0.48 * horizon + 0.52 * upperGlow) * centerGap * uIntensity;

  // Ultra-faint technical hairline grid (72px cells)
  vec2 cell = mod(gl_FragCoord.xy, 72.0);
  float gridLine = step(cell.x, 1.0) + step(cell.y, 1.0);
  float gridMask = clamp(gridLine, 0.0, 1.0) * smoothstep(0.05, 0.75, uv.y) * 0.022;
  col += vec3(0.95, 0.95, 0.94) * gridMask;

  // Subtle film grain
  float grain = (hash21(gl_FragCoord.xy + fract(uTime) * 19.7) - 0.5) * 0.024;
  col += grain;

  fragColor = vec4(max(col, 0.0), 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(
  out: [number, number, number],
  target: [number, number, number],
  t: number,
): void {
  out[0] = lerpNum(out[0], target[0], t);
  out[1] = lerpNum(out[1], target[1], t);
  out[2] = lerpNum(out[2], target[2], t);
}

export function AmbientField({ pathname }: { pathname: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef<RoutePalette>(getPaletteForPath(pathname));
  const triggerRenderRef = useRef<(() => void) | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    targetRef.current = getPaletteForPath(pathname);
    triggerRenderRef.current?.();
  }, [pathname]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      });
    } catch {
      gl = null;
    }

    if (!gl) {
      setFallback(true);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      setFallback(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setFallback(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setFallback(true);
      return;
    }

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uResolution = gl.getUniformLocation(program, "uResolution");
    const uTime = gl.getUniformLocation(program, "uTime");
    const uMouse = gl.getUniformLocation(program, "uMouse");
    const uColorLeft = gl.getUniformLocation(program, "uColorLeft");
    const uColorRight = gl.getUniformLocation(program, "uColorRight");
    const uAccentLeft = gl.getUniformLocation(program, "uAccentLeft");
    const uAccentRight = gl.getUniformLocation(program, "uAccentRight");
    const uCenterDim = gl.getUniformLocation(program, "uCenterDim");
    const uIntensity = gl.getUniformLocation(program, "uIntensity");

    const cur: RoutePalette = {
      left: [...targetRef.current.left],
      right: [...targetRef.current.right],
      accentLeft: [...targetRef.current.accentLeft],
      accentRight: [...targetRef.current.accentRight],
      centerDim: targetRef.current.centerDim,
      intensity: targetRef.current.intensity,
    };

    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let contextLost = false;
    let disposed = false;

    const resize = () => {
      if (!gl || !canvas || contextLost) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };

    const drawFrame = (dt: number, snapColors: boolean) => {
      if (!gl || contextLost || disposed) return;
      const tgt = targetRef.current;
      const k = snapColors ? 1.0 : Math.min(1.0, 1.0 - Math.exp(-dt * 3.8));
      lerpVec3(cur.left, tgt.left, k);
      lerpVec3(cur.right, tgt.right, k);
      lerpVec3(cur.accentLeft, tgt.accentLeft, k);
      lerpVec3(cur.accentRight, tgt.accentRight, k);
      cur.centerDim = lerpNum(cur.centerDim, tgt.centerDim, k);
      cur.intensity = lerpNum(cur.intensity, tgt.intensity, k);

      const mk = snapColors ? 1.0 : Math.min(1.0, 1.0 - Math.exp(-dt * 4.5));
      mouse.x = lerpNum(mouse.x, mouse.tx, mk);
      mouse.y = lerpNum(mouse.y, mouse.ty, mk);

      gl.useProgram(program);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform3f(uColorLeft, cur.left[0], cur.left[1], cur.left[2]);
      gl.uniform3f(uColorRight, cur.right[0], cur.right[1], cur.right[2]);
      gl.uniform3f(uAccentLeft, cur.accentLeft[0], cur.accentLeft[1], cur.accentLeft[2]);
      gl.uniform3f(uAccentRight, cur.accentRight[0], cur.accentRight[1], cur.accentRight[2]);
      gl.uniform1f(uCenterDim, cur.centerDim);
      gl.uniform1f(uIntensity, cur.intensity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const tick = (now: number) => {
      if (disposed || contextLost || document.hidden || reducedMotion) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      elapsed += dt;
      drawFrame(dt, false);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (reducedMotion) {
        drawFrame(0, true);
        return;
      }
      if (!rafId && !document.hidden && !contextLost && !disposed) {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    triggerRenderRef.current = () => {
      if (reducedMotion) {
        drawFrame(0, true);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      mouse.tx = e.clientX / Math.max(window.innerWidth, 1);
      mouse.ty = 1.0 - e.clientY / Math.max(window.innerHeight, 1);
    };

    const onVisibilityChange = () => {
      if (document.hidden && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else {
        startLoop();
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      setFallback(true);
    };

    const onContextRestored = () => {
      contextLost = false;
      setFallback(false);
      resize();
      startLoop();
    };

    resize();
    drawFrame(0, true);
    startLoop();

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    return () => {
      disposed = true;
      triggerRenderRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      gl?.deleteBuffer(posBuf);
      gl?.deleteProgram(program);
      gl?.deleteShader(vs);
      gl?.deleteShader(fs);
    };
  }, []);

  if (fallback) {
    const isPricing = pathname.startsWith("/pricing");
    const isRecommender = pathname.startsWith("/recommender");
    const isAudit = pathname.startsWith("/audit");
    return (
      <div
        className="pointer-events-none fixed inset-0 z-0 transition-all duration-700"
        aria-hidden="true"
        style={{
          background: isPricing
            ? "radial-gradient(60% 45% at 50% 0%, rgba(217,93,30,0.22), transparent 72%), #070808"
            : isRecommender
              ? "radial-gradient(60% 45% at 50% 0%, rgba(181,199,56,0.20), transparent 72%), #070808"
              : isAudit
                ? "radial-gradient(55% 40% at 50% 0%, rgba(100,116,139,0.16), transparent 72%), #070808"
                : "radial-gradient(45% 45% at 22% 0%, rgba(217,93,30,0.20), transparent 70%), radial-gradient(45% 45% at 78% 0%, rgba(181,199,56,0.18), transparent 70%), #070808",
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
