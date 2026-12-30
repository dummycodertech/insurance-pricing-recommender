import { useEffect, useState } from "react";
import { type QualityTier } from "../lib/quality";
import { rendererManager, type RendererStats } from "../lib/rendererManager";

// >>> Diagnostic overlay enabled ONLY when URL contains ?debug=fps
export function FpsDebugOverlay() {
  const [enabled] = useState(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("debug") === "fps";
  });
  const [stats, setStats] = useState<RendererStats | null>(null);

  useEffect(() => {
    if (!enabled) return;
    return rendererManager.subscribeStats(setStats);
  }, [enabled]);

  if (!enabled || !stats) return null;

  return (
    <aside
      aria-label="FPS and quality tier debug overlay"
      className="fixed bottom-4 left-4 z-50 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-1)]/95 p-3 text-xs font-mono-tabular text-[var(--text)] shadow-2xl backdrop-blur-md max-w-xs"
    >
      <div className="flex items-center justify-between gap-4 border-b border-[var(--line)] pb-1.5 mb-2">
        <span className="font-sans font-medium">Render Debug</span>
        <span className="text-[var(--amber)]">{stats.fps} fps</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[var(--text-2)]">
        <dt>Frame time</dt>
        <dd className="text-right text-[var(--text)]">{stats.frameMs.toFixed(1)} ms</dd>
        <dt>Quality tier</dt>
        <dd className="text-right text-[var(--text)]">{stats.tier}</dd>
        <dt>Particles</dt>
        <dd className="text-right text-[var(--text)]">{stats.particleCount.toLocaleString("en-US")}</dd>
        <dt>DPR</dt>
        <dd className="text-right text-[var(--text)]">{stats.dpr.toFixed(2)}</dd>
        <dt>Route</dt>
        <dd className="text-right text-[var(--text)]">{stats.activeRoute}</dd>
        <dt>Context lost</dt>
        <dd className="text-right text-[var(--text)]">{String(stats.contextLost)}</dd>
      </dl>
      <div className="mt-2 truncate text-[var(--text-2)]" title={stats.rendererName}>
        {stats.rendererName}
      </div>
      <div className="mt-2 flex items-center gap-1">
        {(["high", "low", "static"] as QualityTier[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => rendererManager.setTier(t)}
            className={`flex-1 rounded-[6px] border px-2 py-1 text-xs cursor-pointer ${
              stats.tier === t
                ? "border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--text)]"
                : "border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)]"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
    </aside>
  );
}
