import { useEffect, useMemo, useState } from "react";
import { fetchHealth } from "../../lib/api";
import { prefersReducedMotion } from "../../lib/quality";

// >>> E4 ASCII Car Preloader
// First visit per session only. Hard cap 2.5s. "Skip" button always visible.
// Skipped entirely under prefers-reduced-motion. Never blocks content if API fails.

const SESSION_KEY = "ii_preloader_seen";
const HARD_CAP_MS = 2500;

const CAR_ART = [
  "                  _____________________                  ",
  "               __/  \\       |        \\__\\                ",
  "             _/      \\      |         \\  \\_              ",
  "    ________/_________\\_____|__________\\___\\_________    ",
  "  _/  ____                                   ____    \\   ",
  " |   /____\\       === Insurance ===         /____\\    |  ",
  " |___/####\\_________________________________/####\\____|  ",
  "     ( ## )                                 ( ## )       ",
  "      '--'                                   '--'        ",
];

function seededThresholds(): number[][] {
  let state = 4242;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return CAR_ART.map((row, rIdx) => {
    const rowBias = (rIdx / Math.max(1, CAR_ART.length - 1)) * 0.72;
    return row.split("").map(() => rowBias + next() * 0.28);
  });
}

export function AsciiPreloader() {
  const [visible, setVisible] = useState(() => {
    if (typeof window === "undefined") return false;
    if (prefersReducedMotion()) return false;
    if (new URLSearchParams(window.location.search).get("preloader") === "1") return true;
    try {
      return window.sessionStorage.getItem(SESSION_KEY) !== "1";
    } catch {
      return false;
    }
  });

  const [progress, setProgress] = useState(0);
  const [assetsReady, setAssetsReady] = useState(false);
  const [apiStatus, setApiStatus] = useState("checking...");

  const thresholds = useMemo(() => seededThresholds(), []);

  const dismiss = () => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // ignore storage restrictions
    }
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;

    let closed = false;
    let assetsDone = false;
    let apiDone = false;
    const start = performance.now();

    const maybeFinish = () => {
      if (closed) return;
      if (assetsDone && apiDone) {
        setProgress(1);
        window.setTimeout(() => {
          if (!closed) dismiss();
        }, 120);
      }
    };

    const rafLoop = () => {
      if (closed) return;
      const elapsed = performance.now() - start;
      setProgress(Math.min(1, elapsed / 650));
      if (elapsed < 650) {
        window.requestAnimationFrame(rafLoop);
      }
    };
    const rafId = window.requestAnimationFrame(rafLoop);

    // Hard safety cap (2.5s) — never blocks content
    const capTimer = window.setTimeout(() => {
      closed = true;
      dismiss();
    }, HARD_CAP_MS);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closed = true;
        dismiss();
      }
    };
    window.addEventListener("keydown", onKey);

    // Real status line 1: fonts & window load
    Promise.resolve(document.fonts?.ready).then(() => {
      if (closed) return;
      assetsDone = true;
      setAssetsReady(true);
      maybeFinish();
    });

    // Real status line 2: API health check (warms serverless cold start)
    fetchHealth()
      .then((res) => {
        if (closed) return;
        setApiStatus(`ready (${res.git_sha.slice(0, 7)})`);
      })
      .catch(() => {
        if (closed) return;
        setApiStatus("unreachable — showing committed results");
      })
      .finally(() => {
        if (closed) return;
        apiDone = true;
        maybeFinish();
      });

    return () => {
      closed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(capTimer);
      window.removeEventListener("keydown", onKey);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Insurance Intelligence"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg)] px-4"
    >
      <pre
        aria-hidden="true"
        className="font-mono-tabular text-xs sm:text-sm leading-tight text-[var(--amber)] select-none overflow-hidden max-w-full"
      >
        {CAR_ART.map((row, rIdx) => (
          <div key={rIdx} className="whitespace-pre">
            {row.split("").map((ch, cIdx) => {
              const shown = progress >= thresholds[rIdx]![cIdx]!;
              return (
                <span key={cIdx} style={{ opacity: ch === " " ? 0 : shown ? 1 : 0.08 }}>
                  {ch}
                </span>
              );
            })}
          </div>
        ))}
      </pre>

      <div className="mt-6 flex flex-col items-center gap-1.5 font-mono-tabular text-xs text-[var(--text-2)]">
        <div>Assets &amp; fonts: {assetsReady ? "loaded" : "loading..."}</div>
        <div>API health check: {apiStatus}</div>
      </div>

      <button
        type="button"
        onClick={dismiss}
        className="mt-6 rounded-[8px] border border-[var(--line-strong)] px-4 py-1.5 text-xs text-[var(--text)] hover:border-[var(--amber)] transition-colors cursor-pointer"
      >
        Skip
      </button>
    </div>
  );
}
