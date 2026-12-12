"use client";

import { useId, useRef, useState } from "react";
import { Check } from "lucide-react";
import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";
import { Lead, Section, SectionTitle } from "./primitives";

/** Pick a sector, see the compliance checks its scorecards usually carry. */
export function IndustriesSection({
  dict,
}: {
  dict: MarketingDict["industries"];
}) {
  const uid = useId();
  const [sel, setSel] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const item = dict.items[sel]!;

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const step =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? 1
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + dict.items.length) % dict.items.length;
    setSel(next);
    refs.current[next]?.focus();
  };

  return (
    <Section id="industries" labelledBy="industries-title">
      <SectionTitle id="industries-title">{dict.title}</SectionTitle>
      <Lead>{dict.sub}</Lead>
      <div className="mt-14 grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label={dict.title}
          className="-mx-1 flex gap-1 overflow-x-auto pb-1 lg:mx-0 lg:grid lg:content-start lg:overflow-visible"
        >
          {dict.items.map((it, i) => (
            <button
              key={it.name}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${uid}-t${i}`}
              aria-selected={sel === i}
              aria-controls={`${uid}-p`}
              tabIndex={sel === i ? 0 : -1}
              onClick={() => setSel(i)}
              onKeyDown={(e) => onKey(e, i)}
              className={cn(
                "focus-visible:ring-ring/50 shrink-0 rounded-lg px-4 py-2.5 text-left whitespace-nowrap transition-colors outline-none focus-visible:ring-2 lg:text-lg",
                sel === i
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {it.name}
            </button>
          ))}
        </div>
        <div
          id={`${uid}-p`}
          role="tabpanel"
          aria-labelledby={`${uid}-t${sel}`}
          className="bg-card rounded-2xl border"
        >
          <p className="border-b px-6 py-4 font-serif text-2xl tracking-[-0.02em]">
            {item.name}
          </p>
          <ul className="divide-y">
            {item.checks.map((c) => (
              <li key={c} className="flex items-center gap-4 px-6 py-4">
                <span className="bg-pass-soft text-pass grid size-6 shrink-0 place-items-center rounded-full">
                  <Check
                    className="size-3.5"
                    strokeWidth={2.5}
                    aria-hidden="true"
                  />
                </span>
                <span className="text-pretty">{c}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}
