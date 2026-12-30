import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/quality";

// >>> One-shot letter settle animation (used ONCE on Overview section headline)
// Plays once when entering view, finishes in ~780ms, and locks permanently on
// one baseline (translateY(0)). Never reverses or scrambles on scroll up.
// Full sentence is preserved in aria-label; GPU transform/opacity only.

export function LetterParallaxHeading({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const containerRef = useRef<HTMLHeadingElement | null>(null);
  const [settled, setSettled] = useState(() =>
    typeof window !== "undefined" ? prefersReducedMotion() : false,
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || settled) return;
    if (prefersReducedMotion()) {
      setSettled(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSettled(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [settled]);

  // Group into words so narrow screens wrap cleanly between words, never mid-word
  const words = text.split(" ");
  let charCounter = 0;

  return (
    <h2 ref={containerRef} aria-label={text} className={className}>
      {words.map((word, wIdx) => (
        <span key={`${word}-${wIdx}`} aria-hidden="true" className="inline-block whitespace-nowrap">
          {word.split("").map((ch, cIdx) => {
            const idx = charCounter++;
            const initialY = idx % 2 === 0 ? -14 : 14;
            const delayMs = Math.min(idx * 14, 340);
            return (
              <span
                key={`${wIdx}-${cIdx}`}
                style={{
                  transform: settled ? "translate3d(0, 0, 0)" : `translate3d(0, ${initialY}px, 0)`,
                  opacity: settled ? 1 : 0.01,
                  transition: settled
                    ? `transform 440ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, opacity 320ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`
                    : "none",
                }}
                className="inline-block"
              >
                {ch}
              </span>
            );
          })}
          {wIdx < words.length - 1 ? "\u00A0" : ""}
        </span>
      ))}
    </h2>
  );
}
