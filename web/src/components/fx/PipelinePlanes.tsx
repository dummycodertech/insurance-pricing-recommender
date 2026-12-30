import { useEffect, useRef, useState } from "react";
import { manifest, schema, type ResultsArtifact } from "../../lib/artifacts";
import { type QualityTier } from "../../lib/quality";
import { rendererManager, type RenderTask } from "../../lib/rendererManager";
import { formatFixed, formatInt, formatSignedPp } from "../../lib/format";

// >>> E5 3D Canvas-Texture Pipeline Planes (Method page)
// Decision 2: NO rows, real or synthetic. Draws column names, types, and ranges
// from schema.json plus aggregates from results.json onto 2D canvases mapped
// onto staggered 3D planes (two separate tracks: amber freMTPL2, lime CoIL 2000).

const ROUTE_KEY = "/method";

const PLANE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
uniform mat4 uMvp;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uMvp * vec4(aPos, 1.0);
}`;

const PLANE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uAlpha;
out vec4 fragColor;
void main() {
  vec4 c = texture(uTex, vUv);
  fragColor = vec4(c.rgb, c.a * uAlpha);
}`;

interface StageCard {
  id: string;
  track: "pricing" | "ranking";
  step: string;
  title: string;
  accent: string;
  lines: string[];
  x: number;
  z: number;
}

function buildStages(results: ResultsArtifact | null): StageCard[] {
  const numRanges = schema.pricing.numeric_ranges;
  const numKeys = Object.keys(numRanges).slice(0, 5);
  const catKeys = Object.keys(schema.pricing.categories);
  const p2 = results?.phase2_models.primary_evaluation;
  const b5 = results?.phase4_market.primary_market_glm_vs_lgbm.regimes.beta_5?.capped;
  const p5 = results?.phase5_recommender;
  const ev = p5?.full_coil2000_9822;
  const nGroups = results?.phase1_data_audit.split_summary
    ? Object.values(results.phase1_data_audit.split_summary).reduce((s, x) => s + x.n_groups, 0)
    : 0;

  return [
    {
      id: "p1",
      track: "pricing",
      step: "TRACK A · 01",
      title: "freMTPL2 schema",
      accent: "#E79E05",
      x: -1.16,
      z: 0.0,
      lines: [
        "Numeric (type: float/int):",
        ...numKeys.map((k) => {
          const r = numRanges[k]!;
          return `  ${k}: ${Math.floor(r.min)}–${Math.ceil(r.max)}`;
        }),
        `Categorical (${catKeys.length}): ${catKeys.join(", ")}`,
        "Excluded: IDpol, Exposure (weight only)",
      ],
    },
    {
      id: "r1",
      track: "ranking",
      step: "TRACK B · 01",
      title: "CoIL 2000 schema",
      accent: "#B9CC2F",
      x: 1.16,
      z: -0.35,
      lines: [
        "Binary holdings (attrs 65–86): 22 cols",
        `Stated needs keys: ${schema.recommender.needs_keys.length}`,
        `Contribution cols dropped: ${p5 ? p5.dataset.n_forbidden_contribution_cols_dropped : "—"}`,
        "No customer rows stored or rendered",
        "Separate country & dataset (NL vs FR)",
      ],
    },
    {
      id: "p2",
      track: "pricing",
      step: "TRACK A · 02",
      title: "Group split & OOF models",
      accent: "#E79E05",
      x: -1.16,
      z: -2.8,
      lines: [
        `Policies: ${formatInt(manifest.pricing_n_policies)}`,
        `Unique groups: ${nGroups > 0 ? formatInt(nGroups) : "—"} (0% overlap)`,
        `GLM Gini (cap): ${p2?.models.glm ? formatFixed(p2.models.glm.pure_premium_gini_capped, 4) : "—"}`,
        `LGBM Gini (cap): ${p2?.models.lgbm ? formatFixed(p2.models.lgbm.pure_premium_gini_capped, 4) : "—"}`,
        `SHAP gap closed: ${results ? formatFixed(results.phase3_interactions.gap_closed_poisson_deviance.gap_closed.point * 100, 2) : "—"}%`,
      ],
    },
    {
      id: "r2",
      track: "ranking",
      step: "TRACK B · 02",
      title: "CV & EASE matrix",
      accent: "#B9CC2F",
      x: 1.16,
      z: -3.15,
      lines: [
        `Customers: ${p5 ? formatInt(p5.dataset.n_total_customers) : "—"}`,
        `Eligible (2+ held): ${ev ? formatInt(ev.n_eligible_customers) : "—"}`,
        `Popularity Hit@1: ${ev?.models.popularity ? formatFixed(ev.models.popularity.hit1, 4) : "—"}`,
        `EASE Hit@1: ${ev?.models.ease ? formatFixed(ev.models.ease.hit1, 4) : "—"}`,
        `Logistic Hit@1: ${ev?.models.logistic ? formatFixed(ev.models.logistic.hit1, 4) : "—"}`,
      ],
    },
    {
      id: "p3",
      track: "pricing",
      step: "TRACK A · 03",
      title: "Market & POST /api/quote",
      accent: "#E79E05",
      x: -1.16,
      z: -5.6,
      lines: [
        "Demand: simulated (β assumed)",
        `β=5 edge (A−B): ${b5 ? formatSignedPp(b5.lr_a_minus_lr_b, 2) : "—"}`,
        `GLM LR: ${b5 ? formatFixed(b5.insurer_a.loss_ratio * 100, 2) : "—"}%`,
        `LGBM LR: ${b5 ? formatFixed(b5.insurer_b.loss_ratio * 100, 2) : "—"}%`,
        "Serving: pure NumPy (no LightGBM)",
      ],
    },
    {
      id: "r3",
      track: "ranking",
      step: "TRACK B · 03",
      title: "Rules & POST /api/recommend",
      accent: "#B9CC2F",
      x: 1.16,
      z: -5.95,
      lines: [
        "Holdings present: 22×22 EASE matrix",
        "Zero holdings: rules, not ML",
        "No pricing, currency, or claim fields",
        "Credit: UCI & Sentient Machine Res.",
        "Use: non-commercial research only",
      ],
    },
  ];
}

function drawStageCanvas(stage: StageCard): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 400;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#0E1015";
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle top accent band
  ctx.fillStyle = stage.accent;
  ctx.fillRect(0, 0, c.width, 5);

  ctx.strokeStyle = stage.track === "pricing" ? "rgba(231,158,5,0.42)" : "rgba(185,204,47,0.42)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, c.width - 2, c.height - 2);

  ctx.fillStyle = stage.accent;
  ctx.font = '500 18px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(stage.step, 30, 52);

  ctx.fillStyle = "#F4F1EA";
  ctx.font = '600 30px "Plus Jakarta Sans", "Segoe UI", sans-serif';
  ctx.fillText(stage.title, 30, 96);

  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(30, 118);
  ctx.lineTo(c.width - 30, 118);
  ctx.stroke();

  ctx.fillStyle = "#C9C5BC";
  ctx.font = '400 19px "IBM Plex Mono", ui-monospace, monospace';
  let y = 156;
  for (const line of stage.lines) {
    ctx.fillText(line, 30, y);
    y += 29;
  }

  return c;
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

function mat4Translate(tx: number, ty: number, tz: number): Float32Array {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1]);
}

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

export function PipelinePlanes({ results }: { results: ResultsArtifact | null }) {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const camProgressRef = useRef(0);
  const visibleRef = useRef(true);
  const [tier, setTier] = useState<QualityTier>(() => rendererManager.getTier());
  const [contextLost, setContextLost] = useState(false);

  const stages = buildStages(results);

  useEffect(() => {
    const unsubTier = rendererManager.subscribeTier(setTier);
    const unsubStats = rendererManager.subscribeStats((s) => {
      if (s.activeRoute === ROUTE_KEY) setContextLost(s.contextLost);
    });
    return () => {
      unsubTier();
      unsubStats();
    };
  }, []);

  useEffect(() => {
    const el = sectionRef.current;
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

  // Scroll-linked camera travel via lazy GSAP ScrollTrigger (zero pinning)
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || tier === "static") return;
    let cancelled = false;
    let revert: (() => void) | null = null;
    Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
      ([{ default: gsap }, { ScrollTrigger }]) => {
        if (cancelled || !sectionRef.current) return;
        gsap.registerPlugin(ScrollTrigger);
        const ctx = gsap.context(() => {
          ScrollTrigger.create({
            trigger: el,
            start: "top 80%",
            end: "bottom 25%",
            scrub: true,
            onUpdate: (self) => {
              camProgressRef.current = self.progress;
              rendererManager.requestFrame();
            },
          });
        }, el);
        revert = () => ctx.revert();
      },
    );
    return () => {
      cancelled = true;
      revert?.();
    };
  }, [tier]);

  // Wait until results are loaded so attachCanvas runs ONCE per mount
  // (calling loseContext() and re-calling getContext on the same canvas returns null).
  const wantsWebGL = tier !== "static" && results !== null;

  useEffect(() => {
    if (!wantsWebGL) {
      if (tier === "static") rendererManager.disposeRoute(ROUTE_KEY);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = rendererManager.attachCanvas(ROUTE_KEY, canvas, {
      depth: true,
      antialias: true,
      clearColor: [0.027, 0.031, 0.043, 1.0],
    });
    if (!gl) return;

    let prog: WebGLProgram | null = null;
    let vao: WebGLVertexArrayObject | null = null;
    let vbo: WebGLBuffer | null = null;
    let textures: WebGLTexture[] = [];
    let uMvp: WebGLUniformLocation | null = null;
    let uTex: WebGLUniformLocation | null = null;
    let uAlpha: WebGLUniformLocation | null = null;
    const localStages = buildStages(results);

    const task: RenderTask = {
      id: "method-pipeline-planes",
      order: 0,
      isVisible: () => visibleRef.current,
      init: (ctx) => {
        const vs = compile(ctx, ctx.VERTEX_SHADER, PLANE_VERT);
        const fs = compile(ctx, ctx.FRAGMENT_SHADER, PLANE_FRAG);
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
        uTex = ctx.getUniformLocation(prog, "uTex");
        uAlpha = ctx.getUniformLocation(prog, "uAlpha");

        // Quad 1.84 x 1.15 (640x400 aspect, fits cleanly inside frame with depth room)
        const qw = 0.92;
        const qh = 0.575;
        const verts = new Float32Array([
          -qw, -qh, 0, 0, 1,
          qw, -qh, 0, 1, 1,
          qw, qh, 0, 1, 0,
          -qw, -qh, 0, 0, 1,
          qw, qh, 0, 1, 0,
          -qw, qh, 0, 0, 0,
        ]);
        vao = ctx.createVertexArray();
        vbo = ctx.createBuffer();
        ctx.bindVertexArray(vao);
        ctx.bindBuffer(ctx.ARRAY_BUFFER, vbo);
        ctx.bufferData(ctx.ARRAY_BUFFER, verts, ctx.STATIC_DRAW);
        ctx.enableVertexAttribArray(0);
        ctx.vertexAttribPointer(0, 3, ctx.FLOAT, false, 20, 0);
        ctx.enableVertexAttribArray(1);
        ctx.vertexAttribPointer(1, 2, ctx.FLOAT, false, 20, 12);
        ctx.bindVertexArray(null);

        textures = localStages.map((st) => {
          const texCanvas = drawStageCanvas(st);
          const tex = ctx.createTexture()!;
          ctx.bindTexture(ctx.TEXTURE_2D, tex);
          ctx.pixelStorei(ctx.UNPACK_FLIP_Y_WEBGL, false);
          ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGBA, ctx.RGBA, ctx.UNSIGNED_BYTE, texCanvas);
          ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR);
          ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, ctx.LINEAR);
          ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
          ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);
          return tex;
        });
        ctx.bindTexture(ctx.TEXTURE_2D, null);
      },
      render: (ctx, w, h, elapsed) => {
        if (!prog || !vao || textures.length === 0) return;
        const p = camProgressRef.current;
        const aspect = w / Math.max(h, 1);
        const baseCamZ = Math.max(4.65, 4.65 * (1.75 / Math.max(aspect, 0.75)));
        const camZ = baseCamZ - p * 5.0;
        const camY = 0.08 + Math.sin(elapsed * 0.35) * 0.03;
        const proj = mat4Perspective(0.56, aspect, 0.1, 30);
        const view = mat4Translate(0, -camY, -camZ);
        const vp = mat4Mul(proj, view);

        ctx.viewport(0, 0, w, h);
        ctx.enable(ctx.DEPTH_TEST);
        ctx.enable(ctx.BLEND);
        ctx.blendFunc(ctx.SRC_ALPHA, ctx.ONE_MINUS_SRC_ALPHA);
        ctx.useProgram(prog);
        ctx.bindVertexArray(vao);
        ctx.activeTexture(ctx.TEXTURE0);
        ctx.uniform1i(uTex, 0);

        for (let i = localStages.length - 1; i >= 0; i--) {
          const st = localStages[i]!;
          const dz = camZ - st.z;
          if (dz < 0.4) continue;
          const alpha = Math.max(0.22, Math.min(1.0, 1.0 - Math.max(0, dz - 4.6) * 0.16));
          const mvp = mat4Mul(vp, mat4Translate(st.x, 0.16, st.z));
          ctx.bindTexture(ctx.TEXTURE_2D, textures[i]!);
          ctx.uniformMatrix4fv(uMvp, false, mvp);
          ctx.uniform1f(uAlpha, alpha);
          ctx.drawArrays(ctx.TRIANGLES, 0, 6);
        }

        ctx.bindVertexArray(null);
        ctx.disable(ctx.BLEND);
        ctx.disable(ctx.DEPTH_TEST);
      },
      dispose: (ctx) => {
        for (const t of textures) ctx.deleteTexture(t);
        textures = [];
        if (vbo) ctx.deleteBuffer(vbo);
        if (vao) ctx.deleteVertexArray(vao);
        if (prog) ctx.deleteProgram(prog);
        vbo = null;
        vao = null;
        prog = null;
      },
    };

    rendererManager.registerTask(task);
    return () => {
      rendererManager.unregisterTask("method-pipeline-planes");
      rendererManager.disposeRoute(ROUTE_KEY);
    };
  }, [wantsWebGL]); // eslint-disable-line react-hooks/exhaustive-deps

  const useWebGL = tier !== "static" && !contextLost;

  return (
    <div ref={sectionRef} className="flex flex-col gap-5">
      {useWebGL && (
        <div className="relative h-[340px] sm:h-[380px] w-full overflow-hidden rounded-[16px] border border-[var(--line)] bg-[var(--bg)]">
          <canvas ref={canvasRef} className="block w-full h-full" aria-hidden="true" />
          <div className="pointer-events-none absolute bottom-3 inset-x-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-2)]">
            <span>Scroll to move camera from schema to API across both isolated tracks.</span>
            <span>Aggregates &amp; schema metadata only — zero rows</span>
          </div>
        </div>
      )}

      {/* Always-present semantic HTML equivalent (screen readers, reduced motion, fallback) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {(["pricing", "ranking"] as const).map((track) => (
          <div key={track} className="flex flex-col gap-3">
            <div className="text-xs font-medium text-[var(--text)] border-b border-[var(--line)] pb-1.5 flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: track === "pricing" ? "var(--amber)" : "var(--lime)" }}
              />
              {track === "pricing" ? "Track A · freMTPL2 (France)" : "Track B · CoIL 2000 (Netherlands)"}
            </div>
            {stages
              .filter((s) => s.track === track)
              .map((st) => (
                <div key={st.id} className="border-b border-[var(--line)] pb-3 last:border-b-0">
                  <div className="text-xs font-mono-tabular text-[var(--text-2)]">{st.step}</div>
                  <div className="text-sm font-medium text-[var(--text)] mt-0.5">{st.title}</div>
                  <ul className="mt-1.5 flex flex-col gap-0.5 text-xs font-mono-tabular text-[var(--text-2)]">
                    {st.lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}
