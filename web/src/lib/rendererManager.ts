import { getInitialQualityTier, prefersReducedMotion, TIER_CONFIGS, type QualityTier } from "./quality";

// >>> Shared WebGL2 Renderer Manager
// Enforces: one render loop at a time, one live WebGL2 context per route,
// clean disposal on route change, and off-screen/hidden pause. No auto-downgrade.

export interface RenderTask {
  id: string;
  order: number;
  isVisible: () => boolean;
  init: (gl: WebGL2RenderingContext) => void;
  render: (
    gl: WebGL2RenderingContext,
    width: number,
    height: number,
    elapsed: number,
    dt: number,
    tier: QualityTier,
  ) => void;
  dispose: (gl: WebGL2RenderingContext) => void;
}

export interface RendererStats {
  fps: number;
  frameMs: number;
  tier: QualityTier;
  activeRoute: string;
  activeTasks: number;
  particleCount: number;
  dpr: number;
  contextLost: boolean;
  rendererName: string;
}

type StatsListener = (stats: RendererStats) => void;
type TierListener = (tier: QualityTier) => void;

export interface AttachCanvasOptions {
  depth?: boolean;
  antialias?: boolean;
  alpha?: boolean;
  clearColor?: [number, number, number, number];
}

class SharedRendererManager {
  private routeKey: string | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private clearColor: [number, number, number, number] = [0.027, 0.031, 0.043, 1.0]; // #07080B
  private clearDepth = false;
  private tasks = new Map<string, RenderTask>();
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private contextLost = false;
  private tier: QualityTier = "high";
  private rendererName = "unavailable";
  private pendingDisposeTimer: number | null = null;

  // FPS telemetry window (display-only; never auto-downgrades quality tier)
  private fpsWindow: number[] = [];
  private lastStatsEmit = 0;
  private stats: RendererStats = {
    fps: 0,
    frameMs: 0,
    tier: "high",
    activeRoute: "/",
    activeTasks: 0,
    particleCount: TIER_CONFIGS.high.particleCount,
    dpr: 1,
    contextLost: false,
    rendererName: "unavailable",
  };

  private statsListeners = new Set<StatsListener>();
  private tierListeners = new Set<TierListener>();

  constructor() {
    this.tier = getInitialQualityTier();
    if (typeof window !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibility);
      window.addEventListener("resize", this.handleResize);
    }
  }

  getTier(): QualityTier {
    return this.tier;
  }

  setTier(next: QualityTier): void {
    this.applyTier(next);
  }

  private applyTier(next: QualityTier): void {
    if (this.tier === next) return;
    this.tier = next;
    this.handleResize();
    this.stats = {
      ...this.stats,
      tier: next,
      particleCount: TIER_CONFIGS[next].particleCount,
    };
    this.tierListeners.forEach((fn) => fn(next));
    this.emitStats();
    if (next === "static") {
      this.stopLoop();
    } else {
      this.ensureLoop();
    }
  }

  subscribeStats(fn: StatsListener): () => void {
    this.statsListeners.add(fn);
    fn(this.stats);
    return () => this.statsListeners.delete(fn);
  }

  subscribeTier(fn: TierListener): () => void {
    this.tierListeners.add(fn);
    fn(this.tier);
    return () => this.tierListeners.delete(fn);
  }

  attachCanvas(
    routeKey: string,
    canvas: HTMLCanvasElement,
    options?: AttachCanvasOptions,
  ): WebGL2RenderingContext | null {
    if (this.tier === "static") {
      this.stats = { ...this.stats, activeRoute: routeKey, tier: "static" };
      this.emitStats();
      return null;
    }

    // Cancel any deferred StrictMode disposal before attaching/reusing
    if (this.pendingDisposeTimer !== null) {
      window.clearTimeout(this.pendingDisposeTimer);
      this.pendingDisposeTimer = null;
    }

    // Reuse live context on same route + canvas (handles React 19 StrictMode remounts)
    if (
      this.routeKey === routeKey &&
      this.canvas === canvas &&
      this.gl &&
      !this.contextLost &&
      !this.gl.isContextLost()
    ) {
      this.clearDepth = options?.depth ?? false;
      this.clearColor = options?.clearColor ?? [0.027, 0.031, 0.043, 1.0];
      this.handleResize();
      this.stats = {
        ...this.stats,
        activeRoute: routeKey,
        contextLost: false,
        rendererName: this.rendererName,
        particleCount: TIER_CONFIGS[this.tier].particleCount,
      };
      this.emitStats();
      return this.gl;
    }

    // Dispose any prior route's context immediately before creating the new one
    if (this.routeKey !== routeKey || this.canvas !== canvas) {
      this.disposeCurrent();
    }

    this.routeKey = routeKey;
    this.canvas = canvas;
    this.contextLost = false;
    this.clearDepth = options?.depth ?? false;
    this.clearColor = options?.clearColor ?? [0.027, 0.031, 0.043, 1.0];

    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl2", {
        alpha: options?.alpha ?? false,
        antialias: options?.antialias ?? false,
        depth: this.clearDepth,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      gl = null;
    }

    if (!gl) {
      this.applyTier("static");
      return null;
    }

    this.gl = gl;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    this.rendererName = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));

    canvas.addEventListener("webglcontextlost", this.handleContextLost);
    canvas.addEventListener("webglcontextrestored", this.handleContextRestored);

    this.handleResize();
    this.stats = {
      ...this.stats,
      activeRoute: routeKey,
      contextLost: false,
      rendererName: this.rendererName,
      particleCount: TIER_CONFIGS[this.tier].particleCount,
    };
    this.emitStats();
    return gl;
  }

  registerTask(task: RenderTask): void {
    if (!this.gl) return;
    if (this.tasks.has(task.id)) {
      const old = this.tasks.get(task.id)!;
      old.dispose(this.gl);
    }
    this.tasks.set(task.id, task);
    task.init(this.gl);
    this.stats = { ...this.stats, activeTasks: this.tasks.size };
    this.emitStats();
    this.ensureLoop();
  }

  unregisterTask(id: string): void {
    const task = this.tasks.get(id);
    if (task && this.gl && !this.contextLost) {
      task.dispose(this.gl);
    }
    this.tasks.delete(id);
    this.stats = { ...this.stats, activeTasks: this.tasks.size };
    this.emitStats();
    if (this.tasks.size === 0) {
      this.stopLoop();
    }
  }

  // Trigger a single render frame (useful when scrubbed by ScrollTrigger while idle)
  requestFrame(): void {
    if (this.tier === "static" || !this.gl || this.contextLost) return;
    if (!this.rafId) {
      this.renderOnce(0.016);
    }
  }

  disposeRoute(routeKey: string): void {
    if (this.routeKey !== routeKey) return;
    this.stopLoop();
    if (this.pendingDisposeTimer !== null) {
      window.clearTimeout(this.pendingDisposeTimer);
    }
    // Defer loseContext() one tick so React 19 StrictMode remounts can reuse the same canvas
    this.pendingDisposeTimer = window.setTimeout(() => {
      this.pendingDisposeTimer = null;
      if (this.routeKey === routeKey && this.tasks.size === 0) {
        this.disposeCurrent();
      }
    }, 0);
  }

  private disposeCurrent(): void {
    if (this.pendingDisposeTimer !== null) {
      window.clearTimeout(this.pendingDisposeTimer);
      this.pendingDisposeTimer = null;
    }
    this.stopLoop();
    if (this.gl && !this.contextLost) {
      this.tasks.forEach((task) => {
        try {
          task.dispose(this.gl!);
        } catch {
          // ignore disposal errors on lost context
        }
      });
    }
    this.tasks.clear();
    if (this.canvas) {
      this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);
      this.canvas.removeEventListener("webglcontextrestored", this.handleContextRestored);
    }
    if (this.gl) {
      try {
        this.gl.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        // optional extension
      }
    }
    this.gl = null;
    this.canvas = null;
    this.routeKey = null;
    this.fpsWindow = [];
    this.stats = { ...this.stats, activeTasks: 0, fps: 0, frameMs: 0 };
    this.emitStats();
  }

  private handleResize = (): void => {
    if (!this.canvas || !this.gl || this.contextLost) return;
    const maxDpr = TIER_CONFIGS[this.tier].maxDpr;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor((rect.width || window.innerWidth) * dpr));
    const h = Math.max(1, Math.floor((rect.height || window.innerHeight) * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    this.stats = { ...this.stats, dpr };
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.stopLoop();
    } else {
      this.ensureLoop();
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.stopLoop();
    this.stats = { ...this.stats, contextLost: true };
    this.emitStats();
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    if (this.gl) {
      this.tasks.forEach((task) => task.init(this.gl!));
      this.handleResize();
    }
    this.stats = { ...this.stats, contextLost: false };
    this.emitStats();
    this.ensureLoop();
  };

  private ensureLoop(): void {
    if (
      this.rafId ||
      this.contextLost ||
      this.tier === "static" ||
      !this.gl ||
      this.tasks.size === 0 ||
      document.hidden ||
      prefersReducedMotion()
    ) {
      return;
    }
    this.lastTs = performance.now();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private tick = (now: number): void => {
    if (
      this.contextLost ||
      this.tier === "static" ||
      !this.gl ||
      document.hidden ||
      this.tasks.size === 0
    ) {
      this.rafId = 0;
      return;
    }

    const rawDtMs = now - this.lastTs;
    const dt = Math.min(0.05, Math.max(0.001, rawDtMs / 1000));
    this.lastTs = now;

    // Check if any task is visible; skip drawing if all off-screen
    let anyVisible = false;
    this.tasks.forEach((t) => {
      if (t.isVisible()) anyVisible = true;
    });

    if (anyVisible) {
      this.elapsed += dt;
      this.renderOnce(dt);

      // Update FPS telemetry window (only when actively visible)
      if (rawDtMs > 0 && rawDtMs < 250) {
        this.fpsWindow.push(rawDtMs);
        if (this.fpsWindow.length > 30) this.fpsWindow.shift();
      }

      if (now - this.lastStatsEmit > 450 && this.fpsWindow.length > 0) {
        const avgMs = this.fpsWindow.reduce((s, x) => s + x, 0) / this.fpsWindow.length;
        this.stats = {
          ...this.stats,
          frameMs: avgMs,
          fps: avgMs > 0 ? Math.min(144, Math.round(1000 / avgMs)) : 0,
        };
        this.lastStatsEmit = now;
        this.emitStats();
      }
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };

  private renderOnce(dt: number): void {
    if (!this.gl || !this.canvas) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ordered = [...this.tasks.values()].sort((a, b) => a.order - b.order);
    this.gl.clearColor(this.clearColor[0], this.clearColor[1], this.clearColor[2], this.clearColor[3]);
    this.gl.clear(
      this.clearDepth
        ? this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT
        : this.gl.COLOR_BUFFER_BIT,
    );
    for (const task of ordered) {
      if (task.isVisible()) {
        task.render(this.gl, w, h, this.elapsed, dt, this.tier);
      }
    }
  }

  private emitStats(): void {
    const snap = { ...this.stats };
    this.statsListeners.forEach((fn) => fn(snap));
  }
}

export const rendererManager = new SharedRendererManager();
