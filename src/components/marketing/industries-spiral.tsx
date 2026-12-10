"use client";

import {
  Building2,
  Check,
  HeartPulse,
  Landmark,
  Radio,
  Shield,
  Users,
  Zap,
} from "lucide-react";
import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";
import { Eyebrow, Lead, SectionTitle, WRAP } from "./primitives";
import { Reveal } from "./reveal";
import { SpiralGallery } from "./spiral-gallery";

const ICONS = [Landmark, Radio, Shield, Zap, HeartPulse, Users, Building2];

/**
 * Industries as a spiral gallery on wide screens (each sector swings round to the front as
 * you scroll), and a plain grid on phones, short screens and with reduced motion.
 */
export function IndustriesSpiral({
  dict,
}: {
  dict: MarketingDict["industries"];
}) {
  const card = (i: number, inSpiral: boolean) => {
    const ind = dict.items[i]!;
    const Icon = ICONS[i] ?? Building2;
    return (
      <article
        className={cn(
          "bg-card rounded-3xl border",
          inSpiral ? "p-7" : "h-full rounded-2xl p-6",
        )}
      >
        <span
          className={cn(
            "bg-brand text-brand-foreground grid shrink-0 place-items-center ring-1 ring-black/10",
            inSpiral ? "size-12 rounded-2xl" : "size-10 rounded-xl",
          )}
          aria-hidden="true"
        >
          <Icon className={inSpiral ? "size-6" : "size-5"} />
        </span>
        <h3
          className={cn(
            "mt-5 leading-tight",
            inSpiral ? "font-serif text-3xl" : "text-lg font-medium",
          )}
        >
          {ind.name}
        </h3>
        <ul
          className={cn("grid", inSpiral ? "mt-6 gap-2" : "mt-4 gap-2 text-sm")}
        >
          {ind.checks.map((c) => (
            <li
              key={c}
              className={cn(
                "flex items-start gap-3",
                inSpiral
                  ? "bg-muted/40 rounded-xl border px-3.5 py-3 text-sm"
                  : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "grid shrink-0 place-items-center rounded-full",
                  inSpiral
                    ? "bg-pass/15 text-pass mt-px size-5"
                    : "bg-pass mt-2 size-1.5",
                )}
                aria-hidden="true"
              >
                {inSpiral && <Check className="size-3" strokeWidth={3} />}
              </span>
              {c}
            </li>
          ))}
        </ul>
      </article>
    );
  };

  return (
    <SpiralGallery
      id="industries"
      titleId="industries-title"
      eyebrow={dict.eyebrow}
      title={dict.title}
      sub={dict.sub}
      count={dict.items.length}
      itemKey={(i) => dict.items[i]!.name}
      renderCard={(i) => card(i, true)}
      fallback={
        <div className={cn(WRAP, "py-20 sm:py-28")}>
          <Eyebrow>{dict.eyebrow}</Eyebrow>
          <SectionTitle id="industries-title">{dict.title}</SectionTitle>
          <Lead>{dict.sub}</Lead>
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {dict.items.map((ind, i) => (
              <Reveal as="li" key={ind.name} delay={(i % 4) * 70}>
                {card(i, false)}
              </Reveal>
            ))}
          </ul>
        </div>
      }
    />
  );
}
