import { useEffect, useRef, useState } from "react";
import { useInView, useMotionValue, useReducedMotion, useSpring } from "framer-motion";

export function AnimatedNumber({
  value,
  format,
  className = "",
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const motionVal = useMotionValue(value);
  const spring = useSpring(motionVal, { stiffness: 190, damping: 28, mass: 0.6 });
  const [display, setDisplay] = useState(() => format(value));

  useEffect(() => {
    if (reduced) {
      setDisplay(format(value));
      return;
    }
    motionVal.set(value);
  }, [value, reduced, motionVal, format]);

  useEffect(() => {
    if (reduced) return;
    return spring.on("change", (latest) => {
      setDisplay(format(latest));
    });
  }, [spring, format, reduced]);

  return <span className={className}>{display}</span>;
}

export function CountUpNumber({
  value,
  format,
  className = "",
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const reduced = useReducedMotion();
  const motionVal = useMotionValue(0);
  const spring = useSpring(motionVal, { stiffness: 80, damping: 20, mass: 0.9 });
  const [display, setDisplay] = useState(() => (reduced ? format(value) : format(0)));

  useEffect(() => {
    if (!inView) return;
    if (reduced) {
      setDisplay(format(value));
      return;
    }
    motionVal.set(value);
  }, [inView, value, reduced, motionVal, format]);

  useEffect(() => {
    if (reduced) return;
    return spring.on("change", (latest) => {
      setDisplay(format(latest));
    });
  }, [spring, format, reduced]);

  return (
    <span ref={ref} className={className}>
      {display}
    </span>
  );
}
