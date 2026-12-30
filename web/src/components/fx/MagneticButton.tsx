import { useRef, type PointerEvent, type ReactNode } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { prefersReducedMotion } from "../../lib/quality";

// >>> E3 Magnetic Button (fine pointers only)
// Allowed ONLY on: "Launch Pricing Lab", "Score both insurers", "Get recommendations".
// Outer wrapper shifts up to 6px, inner label shifts up to 10px, springs back on leave.
// Focus ring on the nested button/link stays completely unaffected.

const SPRING = { stiffness: 260, damping: 18, mass: 0.45 };
const MAX_OUTER_PX = 6;
const MAX_INNER_PX = 10;

export function MagneticButton({
  children,
  className = "",
}: {
  children: (labelStyle: { x: ReturnType<typeof useSpring>; y: ReturnType<typeof useSpring> }) => ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const outerX = useMotionValue(0);
  const outerY = useMotionValue(0);
  const innerX = useMotionValue(0);
  const innerY = useMotionValue(0);

  const sx = useSpring(outerX, SPRING);
  const sy = useSpring(outerY, SPRING);
  const lx = useSpring(innerX, SPRING);
  const ly = useSpring(innerY, SPRING);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion()) return;
    if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
    const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height / 2)));
    outerX.set(dx * MAX_OUTER_PX);
    outerY.set(dy * MAX_OUTER_PX);
    innerX.set(dx * MAX_INNER_PX);
    innerY.set(dy * MAX_INNER_PX);
  };

  const onLeave = () => {
    outerX.set(0);
    outerY.set(0);
    innerX.set(0);
    innerY.set(0);
  };

  return (
    <motion.div
      ref={ref}
      style={{ x: sx, y: sy }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={`inline-flex ${className}`}
    >
      {children({ x: lx, y: ly })}
    </motion.div>
  );
}
