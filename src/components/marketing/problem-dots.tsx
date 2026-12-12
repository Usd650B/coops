"use client";

import { useEffect, useRef, useState } from "react";
import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";

const LIT_BEFORE = new Set([23, 68]);

/** 100 calls: 2 lit (manual sampling), then all 100 light up when scrolled into view. */
export function ProblemDots({ dict }: { dict: MarketingDict["problem"] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timer = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          timer = window.setTimeout(() => setAll(true), reduced ? 0 : 1400);
          io.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, []);

  return (
    <div ref={ref} className="bg-card rounded-2xl border p-5 sm:p-8">
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium" aria-live="polite">
          {all ? dict.after : dict.before}
        </p>
        <p className="font-serif text-4xl leading-none tracking-[-0.03em] tabular-nums">
          <span className={all ? "text-pass" : "text-alert"}>{all ? 100 : 2}</span>
          <span className="text-muted-foreground text-base font-normal">/100</span>
        </p>
      </div>
      <ol className="grid grid-cols-10 gap-1.5 sm:gap-2" aria-label={dict.caption}>
        {Array.from({ length: 100 }, (_, i) => {
          const lit = all || LIT_BEFORE.has(i);
          return (
            <li
              key={i}
              className={cn(
                "aspect-square rounded-full transition-[background-color,color] duration-500",
                lit ? "bg-brand text-brand-foreground" : "bg-muted text-muted-foreground/40",
              )}
              style={{ transitionDelay: all && !LIT_BEFORE.has(i) ? `${(i % 10) * 25 + Math.floor(i / 10) * 25}ms` : undefined }}
            >
              <span className="phone-glyph block size-full" aria-hidden="true" />
            </li>
          );
        })}
      </ol>
      <p className="text-muted-foreground mt-4 text-xs">{dict.caption}</p>
    </div>
  );
}
