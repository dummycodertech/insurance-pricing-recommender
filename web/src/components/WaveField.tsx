import { useEffect, useRef, useState } from "react";

const STRANDS = 52;
const SEGMENTS = 96;

const VERT_SRC = `#version 300 es
precision highp float;
in vec2 aGrid;
uniform float uTime;
uniform vec2 uMouse;
uniform float uAspect;
out float vDepth;
out float vCrest;
out float vEdge;

void main() {
  float x = (aGrid.x * 2.0 - 1.0) * 1.48;
  float zNorm = aGrid.y;
  float z = mix(0.15, 2.35, zNorm);
  float t = uTime * 0.34;

  // Multi-harmonic actuarial density / ridge surface
  float w1 = sin(x * 2.15 + z * 2.6 + t) * 0.14;
  float w2 = sin(x * 4.10 - z * 1.8 - t * 0.65) * 0.06;
  float w3 = cos(x * 1.30 + z * 4.4 + t * 0.42) * 0.07;
  float ridge = exp(-pow(x * 0.92 + sin(z * 1.1 + t * 0.22) * 0.22, 2.0)) * 0.18;
  float y = (w1 + w2 + w3) * (0.65 + 0.55 * (1.0 - zNorm)) + ridge;

  // Gentle cursor elevation parallax
  float pitch = -0.34 + (uMouse.y - 0.5) * 0.11;
  float shiftX = (uMouse.x - 0.5) * 0.14;
  float cy = y - 0.24;
  float cz = z + 0.92;

  float ry = cy * cos(pitch) - cz * sin(pitch);
  float rz = cy * sin(pitch) + cz * cos(pitch);
  float persp = 1.42 / max(rz, 0.25);

  float px = (x + shiftX) * persp / max(uAspect * 0.62, 0.72);
  float py = (ry + 0.12) * persp - 0.06;

  vDepth = 1.0 - zNorm;
  vCrest = smoothstep(0.11, 0.31, y);
  vEdge = smoothstep(1.48, 1.02, abs(x));
  gl_Position = vec4(px, py, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in float vDepth;
in float vCrest;
in float vEdge;
out vec4 fragColor;

void main() {
  vec3 trough = vec3(0.106, 0.122, 0.149); // #1B1F26
  vec3 chalk  = vec3(0.788, 0.776, 0.745); // #C9C6BE
  vec3 ochre  = vec3(0.780, 0.388, 0.231); // #C7633B

  float front = smoothstep(0.0, 1.0, vDepth);
  vec3 col = mix(trough, chalk, front * (0.48 + 0.42 * vCrest));
  col = mix(col, ochre, vCrest * front * 0.36);

  float alpha = mix(0.12, 0.42, front) * (0.68 + 0.32 * vCrest) * vEdge;
  fragColor = vec4(col, alpha);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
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

export function WaveField() {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl2", {
        alpha: true,
        antialias: true,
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

    const vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) {
      setFallback(true);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setFallback(true);
      return;
    }

    const vertsPerLine = SEGMENTS + 1;
    const data = new Float32Array(STRANDS * vertsPerLine * 2);
    let ptr = 0;
    for (let j = 0; j < STRANDS; j++) {
      const zNorm = j / (STRANDS - 1);
      for (let i = 0; i <= SEGMENTS; i++) {
        data[ptr++] = i / SEGMENTS;
        data[ptr++] = zNorm;
      }
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const aGrid = gl.getAttribLocation(prog, "aGrid");
    gl.enableVertexAttribArray(aGrid);
    gl.vertexAttribPointer(aGrid, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, "uTime");
    const uMouse = gl.getUniformLocation(prog, "uMouse");
    const uAspect = gl.getUniformLocation(prog, "uAspect");

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 1.8;
    let inView = true;
    let lost = false;
    let disposed = false;

    const resize = () => {
      if (!gl || lost) return;
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };

    const draw = (dt: number) => {
      if (!gl || lost || disposed) return;
      const k = reduced ? 1.0 : Math.min(1.0, 1.0 - Math.exp(-dt * 4.0));
      mouse.x += (mouse.tx - mouse.x) * k;
      mouse.y += (mouse.ty - mouse.y) * k;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uAspect, canvas.width / Math.max(canvas.height, 1));

      for (let j = 0; j < STRANDS; j++) {
        gl.drawArrays(gl.LINE_STRIP, j * vertsPerLine, vertsPerLine);
      }
    };

    const tick = (now: number) => {
      if (disposed || lost || document.hidden || !inView || reduced) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      elapsed += dt;
      draw(dt);
      rafId = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (reduced) {
        draw(0);
        return;
      }
      if (!rafId && !document.hidden && inView && !lost && !disposed) {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((e) => e.isIntersecting);
        if (!inView && rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        } else {
          start();
        }
      },
      { threshold: 0.01 },
    );
    io.observe(wrap);

    const onMove = (e: PointerEvent) => {
      if (reduced) return;
      mouse.tx = e.clientX / Math.max(window.innerWidth, 1);
      mouse.ty = e.clientY / Math.max(window.innerHeight, 1);
    };
    const onVis = () => {
      if (document.hidden && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else {
        start();
      }
    };
    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      setFallback(true);
    };
    const onRestored = () => {
      lost = false;
      setFallback(false);
      resize();
      start();
    };

    resize();
    draw(0);
    start();

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      gl?.deleteBuffer(buf);
      gl?.deleteProgram(prog);
      gl?.deleteShader(vs);
      gl?.deleteShader(fs);
    };
  }, []);

  return (
    <div ref={wrapRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {fallback ? (
        <div
          className="h-full w-full"
          style={{
            background:
              "radial-gradient(60% 45% at 62% 55%, rgba(199,99,59,0.08), transparent 70%), radial-gradient(70% 50% at 35% 48%, rgba(201,198,190,0.06), transparent 72%)",
          }}
        />
      ) : (
        <canvas ref={canvasRef} className="h-full w-full" />
      )}
      {/* Seamless vertical fade into solid matte carbon #0A0B0D */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(10,11,13,0.45) 0%, rgba(10,11,13,0.05) 38%, rgba(10,11,13,0.82) 86%, #0A0B0D 100%)",
        }}
      />
    </div>
  );
}
