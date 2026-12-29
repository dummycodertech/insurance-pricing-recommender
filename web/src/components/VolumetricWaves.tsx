import { useEffect, useRef, useState } from "react";

export type WaveVariant = "hero" | "pricing" | "recommender";

const STRANDS = 96;
const SEGMENTS = 159; // 160 vertices per strand

const VERT_SRC = `#version 300 es
precision highp float;

// aData = (u in [0,1], strandNorm in [0,1], ribbonEdge: 1.0 crest / 0.0 skirt)
in vec3 aData;
uniform float uTime;
uniform vec2 uMouse;
uniform float uAspect;
uniform float uMode; // 0.0 hero, 1.0 pricing, 2.0 recommender

out float vU;
out float vDepth;
out float vCrest;
out float vEdge;
out float vRibbon;

// Smooth pseudo-curl 2D ridge displacement
float ridgeWave(float x, float z, float t) {
  float w1 = sin(x * 1.95 + z * 2.45 + t * 0.92) * 0.16;
  float w2 = sin(x * 3.85 - z * 1.90 - t * 0.68 + sin(z * 2.1) * 0.7) * 0.075;
  float w3 = cos(x * 1.15 + z * 4.20 + t * 0.44) * 0.095;
  float curl = sin(x * 5.20 + cos(z * 3.1 + t * 0.5) * 1.35 + t * 0.35) * 0.028;
  float swellA = exp(-pow((x + 0.55 - sin(z * 0.9 + t * 0.25) * 0.22) * 0.85, 2.0)) * 0.22;
  float swellB = exp(-pow((x - 0.68 + cos(z * 1.1 - t * 0.22) * 0.18) * 0.92, 2.0)) * 0.19;
  return w1 + w2 + w3 + curl + swellA + swellB;
}

void main() {
  float u = aData.x;
  float zNorm = aData.y; // 0 = foreground, 1 = far background
  float ribbon = aData.z; // 1 = crest line, 0 = soft lower skirt

  float x = (u * 2.0 - 1.0) * 1.72;
  float z = mix(0.18, 2.55, zNorm);
  float t = uTime * 0.42;

  float h = ridgeWave(x, z, t) * (0.62 + 0.52 * (1.0 - zNorm));
  // Lower ribbon skirt creates dense volumetric shading across valleys
  float skirtDrop = (1.0 - ribbon) * mix(0.085, 0.045, zNorm);
  float y = h - skirtDrop;

  // Spring-damped cursor elevation & tilt parallax
  float pitch = mix(-0.30, -0.22, step(0.5, uMode)) + (uMouse.y - 0.5) * 0.10;
  float tilt = (uMouse.x - 0.5) * 0.08;
  float shiftX = (uMouse.x - 0.5) * 0.16;

  float cy = y - mix(0.16, 0.08, step(0.5, uMode)) + x * tilt;
  float cz = z + 0.88;

  float ry = cy * cos(pitch) - cz * sin(pitch);
  float rz = cy * sin(pitch) + cz * cos(pitch);
  float persp = 1.48 / max(rz, 0.24);

  float px = (x + shiftX) * persp / max(uAspect * 0.58, 0.72);
  float pyBase = mix(-0.10, -0.02, step(0.5, uMode));
  float py = (ry + 0.18) * persp + pyBase;

  vU = u;
  vDepth = 1.0 - zNorm;
  vCrest = smoothstep(0.10, 0.42, h);
  vEdge = smoothstep(0.0, 0.11, u) * smoothstep(1.0, 0.89, u);
  vRibbon = ribbon;
  gl_Position = vec4(px, py, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision mediump float;

in float vU;
in float vDepth;
in float vCrest;
in float vEdge;
in float vRibbon;

uniform float uMode; // 0 = hero dual, 1 = pricing amber, 2 = recommender olive
out vec4 fragColor;

void main() {
  // Hero Palette: Molten Amber/Copper sweeping right to Smoked Olive/Chartreuse Gold
  vec3 amberDeep = vec3(0.353, 0.094, 0.051);   // #5A180D
  vec3 copperMid = vec3(0.851, 0.357, 0.086);   // #D95B16
  vec3 amberTop  = vec3(0.961, 0.620, 0.043);   // #F59E0B
  vec3 champPeak = vec3(1.000, 0.949, 0.839);   // #FFF2D6

  vec3 oliveDeep = vec3(0.235, 0.290, 0.071);   // #3C4A12
  vec3 oliveGold = vec3(0.722, 0.800, 0.220);   // #B8CC38
  vec3 olivePeak = vec3(0.925, 0.949, 0.729);   // #ECF2BA

  vec3 leftCol  = mix(amberDeep, mix(copperMid, amberTop, vCrest), 0.35 + 0.65 * vDepth);
  vec3 rightCol = mix(oliveDeep, oliveGold, 0.28 + 0.72 * vDepth * (0.55 + 0.45 * vCrest));

  float mixSide = smoothstep(0.42, 0.88, vU);
  vec3 col = leftCol;
  vec3 peak = champPeak;

  if (uMode < 0.5) {
    col = mix(leftCol, rightCol, mixSide);
    peak = mix(champPeak, olivePeak, mixSide);
  } else if (uMode < 1.5) {
    col = leftCol * 0.95;
    peak = champPeak;
  } else {
    col = rightCol * 0.95;
    peak = olivePeak;
  }

  // Bright warm specular crest highlights where wave height peaks
  col = mix(col, peak, pow(vCrest, 1.8) * pow(vRibbon, 1.4) * 0.78);

  // Additive optical glow attenuation (bright crest, soft fading skirt)
  float ribbonAlpha = pow(vRibbon, 2.3);
  float depthAtten = mix(0.20, 1.0, pow(vDepth, 0.85));
  float modeGain = uMode < 0.5 ? 0.145 : 0.115;
  float alpha = ribbonAlpha * depthAtten * (0.52 + 0.48 * vCrest) * vEdge * modeGain;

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

export function VolumetricWaves({
  variant = "hero",
  className = "",
}: {
  variant?: WaveVariant;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);

  const modeVal = variant === "hero" ? 0 : variant === "pricing" ? 1 : 2;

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
        powerPreference: "high-performance",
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

    // Build 96 back-to-front TRIANGLE_STRIP ribbons (2 vertices per X station: skirt + crest)
    const vertsPerX = 2;
    const vertsPerStrand = (SEGMENTS + 1) * vertsPerX;
    const data = new Float32Array(STRANDS * vertsPerStrand * 3);
    let ptr = 0;
    for (let j = STRANDS - 1; j >= 0; j--) {
      const zNorm = j / (STRANDS - 1);
      for (let i = 0; i <= SEGMENTS; i++) {
        const u = i / SEGMENTS;
        // Skirt vertex (0.0)
        data[ptr++] = u;
        data[ptr++] = zNorm;
        data[ptr++] = 0.0;
        // Crest vertex (1.0)
        data[ptr++] = u;
        data[ptr++] = zNorm;
        data[ptr++] = 1.0;
      }
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const aData = gl.getAttribLocation(prog, "aData");
    gl.enableVertexAttribArray(aData);
    gl.vertexAttribPointer(aData, 3, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, "uTime");
    const uMouse = gl.getUniformLocation(prog, "uMouse");
    const uAspect = gl.getUniformLocation(prog, "uAspect");
    const uMode = gl.getUniformLocation(prog, "uMode");

    // Additive luminous glow blending
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    const mouse = { x: 0.5, y: 0.5, vx: 0, vy: 0, tx: 0.5, ty: 0.5 };
    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 2.4;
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
      if (!reduced) {
        // Spring-damped cursor parallax
        const stiff = 26;
        const damp = 8.2;
        mouse.vx += ((mouse.tx - mouse.x) * stiff - mouse.vx * damp) * dt;
        mouse.vy += ((mouse.ty - mouse.y) * stiff - mouse.vy * damp) * dt;
        mouse.x += mouse.vx * dt;
        mouse.y += mouse.vy * dt;
      }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uAspect, canvas.width / Math.max(canvas.height, 1));
      gl.uniform1f(uMode, modeVal);

      for (let s = 0; s < STRANDS; s++) {
        gl.drawArrays(gl.TRIANGLE_STRIP, s * vertsPerStrand, vertsPerStrand);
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
  }, [modeVal]);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {fallback ? (
        <div
          className="h-full w-full"
          style={{
            background:
              variant === "pricing"
                ? "radial-gradient(65% 80% at 50% 10%, rgba(217,91,22,0.34), rgba(90,24,13,0.22) 55%, transparent 80%)"
                : variant === "recommender"
                  ? "radial-gradient(65% 80% at 50% 10%, rgba(184,204,56,0.28), rgba(60,74,18,0.20) 55%, transparent 80%)"
                  : "radial-gradient(50% 60% at 28% 55%, rgba(217,91,22,0.32), transparent 68%), radial-gradient(45% 55% at 78% 55%, rgba(184,204,56,0.26), transparent 68%)",
          }}
        />
      ) : (
        <canvas ref={canvasRef} className="h-full w-full" />
      )}
      {/* Bottom seam fade cleanly into solid #08090B */}
      <div
        className="absolute inset-0"
        style={{
          background:
            variant === "hero"
              ? "linear-gradient(180deg, rgba(8,9,11,0.46) 0%, rgba(8,9,11,0.04) 36%, rgba(8,9,11,0.48) 76%, #08090B 100%)"
              : "linear-gradient(180deg, rgba(8,9,11,0.18) 0%, rgba(8,9,11,0.32) 58%, #08090B 100%)",
        }}
      />
    </div>
  );
}
