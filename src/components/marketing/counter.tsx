"use client";

import { useEffect, useRef, useState } from "react";

/** Number that ticks up from 0 when scrolled into view. Static under reduced motion. */
export function Counter({
  to,
  duration = 1400,
  format = (n) => String(Math.round(n)),
  className,
  start = false,
}: {
  to: number;
  duration?: number;
  format?: (n: number) => string;
  className?: string;
  /** Start immediately instead of waiting for visibility. */
  start?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(to);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const run = () => {
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        setValue(to * eased);
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      setValue(0);
      raf = requestAnimationFrame(tick);
    };
    if (start) {
      run();
      return () => cancelAnimationFrame(raf);
    }
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) {
        run();
        io.disconnect();
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to, duration, start]);

  return (
    <span ref={ref} className={className}>
      {format(value)}
    </span>
  );
}
