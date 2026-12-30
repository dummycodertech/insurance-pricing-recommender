import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "../../lib/quality";

// >>> E8 Letter Parallax (used ONCE on Overview section headline)
// Alternate letters travel at two vertical speeds on scroll and align
// EXACTLY at y = 0 when the heading reaches the vertical center of the viewport.
// Full sentence is preserved in aria-label; GPU transform only.

export function LetterParallaxHeading({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const containerRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || prefersReducedMotion()) return;

    let killed = false;
    let revert: (() => void) | null = null;

    Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
      ([{ default: gsap }, { ScrollTrigger }]) => {
        if (killed || !containerRef.current) return;
        gsap.registerPlugin(ScrollTrigger);

        const letters = containerRef.current.querySelectorAll<HTMLSpanElement>("[data-lp-char]");
        const evens: HTMLSpanElement[] = [];
        const odds: HTMLSpanElement[] = [];
        letters.forEach((node) => {
          const idx = Number(node.dataset.lpIdx ?? "0");
          if (idx % 2 === 0) evens.push(node);
          else odds.push(node);
        });

        const ctx = gsap.context(() => {
          // ScrollTrigger progress 0.5 occurs when element center hits viewport center,
          // where both even and odd streams meet at EXACTLY y = 0.
          const update = (progress: number) => {
            const delta = (0.5 - progress) * 2.0; // +1 entering bottom, 0 dead center, -1 exiting top
            const yEven = delta * -20;
            const yOdd = delta * 20;
            gsap.set(evens, { y: yEven });
            gsap.set(odds, { y: yOdd });
          };

          update(0.5);
          ScrollTrigger.create({
            trigger: el,
            start: "top bottom",
            end: "bottom top",
            scrub: true,
            onUpdate: (self) => update(self.progress),
          });
        }, el);

        revert = () => ctx.revert();
      },
    );

    return () => {
      killed = true;
      revert?.();
    };
  }, []);

  // Group into words so narrow screens wrap cleanly between words, never mid-word
  const words = text.split(" ");
  let charCounter = 0;

  return (
    <h2 ref={containerRef} aria-label={text} className={className}>
      {words.map((word, wIdx) => (
        <span key={`${word}-${wIdx}`} aria-hidden="true" className="inline-block whitespace-nowrap">
          {word.split("").map((ch, cIdx) => {
            const idx = charCounter++;
            return (
              <span
                key={`${wIdx}-${cIdx}`}
                data-lp-char="1"
                data-lp-idx={idx}
                className="inline-block will-change-transform"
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
