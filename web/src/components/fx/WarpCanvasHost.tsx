import { useEffect, useRef, useState } from "react";
import type { QualityTier } from "../../lib/quality";
import { rendererManager } from "../../lib/rendererManager";
import { createDomainWarpTask, WARP_H, WARP_W } from "./domainWarpTask";

// >>> Route-scoped WebGL2 host for routes without a 3D hero/model canvas
// Keeps strictly one live WebGL2 context per route via rendererManager.
export default function WarpCanvasHost({ routeKey }: { routeKey: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tier, setTier] = useState<QualityTier>(() => rendererManager.getTier());

  useEffect(() => rendererManager.subscribeTier(setTier), []);

  const wantsWebGL = tier !== "static";

  useEffect(() => {
    if (!wantsWebGL) {
      rendererManager.disposeRoute(routeKey);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = rendererManager.attachCanvas(routeKey, canvas, {
      depth: false,
      antialias: false,
      clearColor: [0.027, 0.031, 0.043, 1.0],
    });
    if (!gl) return;

    const taskId = `domain-warp-${routeKey}`;
    const task = createDomainWarpTask({ id: taskId, clearAfter: false });
    rendererManager.registerTask(task);

    return () => {
      rendererManager.unregisterTask(taskId);
      rendererManager.disposeRoute(routeKey);
    };
  }, [wantsWebGL, routeKey]);

  if (!wantsWebGL) return null;

  return (
    <canvas
      ref={canvasRef}
      width={WARP_W}
      height={WARP_H}
      aria-hidden="true"
      className="fixed top-0 left-0 w-[160px] h-[120px] -z-10 pointer-events-none"
    />
  );
}
