"use client";

import { useState } from "react";
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDuration } from "@/lib/calls/files";
import { cn } from "@/lib/utils";
import type { CriterionVerdict } from "@/lib/supabase/database.types";

export type ScoreRow = {
  key: string;
  label: string;
  critical: boolean;
  score: number;
  max: number;
  verdict: CriterionVerdict;
  reasoning: string | null;
  evidence: string | null;
  startMs: number | null;
  needsReview: boolean;
};

export type ScoreSection = { title: string; rows: ScoreRow[] };

const VERDICT: Record<
  CriterionVerdict,
  { label: string; icon: typeof CircleCheck; className: string }
> = {
  met: { label: "Met", icon: CircleCheck, className: "text-pass" },
  partial: { label: "Partly met", icon: CircleMinus, className: "text-review" },
  not_met: { label: "Not met", icon: CircleX, className: "text-alert" },
  not_applicable: {
    label: "Not applicable",
    icon: CircleDashed,
    className: "text-muted-foreground",
  },
};

/** Asks the transcript player to jump to a moment in the call. */
export function seekTo(ms: number) {
  window.dispatchEvent(new CustomEvent("coops:seek", { detail: ms }));
}

function fmt(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function ScorePanel({
  pct,
  total,
  max,
  passed,
  autoFailed,
  needsReview,
  passThreshold,
  summary,
  sections,
  provenance,
}: {
  pct: number;
  total: number;
  max: number;
  passed: boolean;
  autoFailed: boolean;
  needsReview: boolean;
  passThreshold: number;
  summary: string | null;
  sections: ScoreSection[];
  provenance: string;
}) {
  const [open, setOpen] = useState<Set<string>>(
    () =>
      new Set(
        sections.flatMap((s) =>
          s.rows.filter((r) => r.verdict !== "met").map((r) => r.key),
        ),
      ),
  );
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <section aria-labelledby="score-heading" className="grid gap-4">
      <div className="bg-card grid gap-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <div>
            <h2 id="score-heading" className="text-muted-foreground text-xs">
              Score
            </h2>
            <p
              className={cn(
                "text-4xl font-semibold tabular-nums",
                passed ? "text-pass" : "text-alert",
              )}
            >
              {fmt(pct)}%
            </p>
          </div>
          <div className="grid gap-1 pb-1">
            <div className="flex flex-wrap gap-1.5">
              <Badge
                className={
                  passed ? "bg-pass-soft text-pass" : "bg-alert-soft text-alert"
                }
              >
                {passed ? "Pass" : "Fail"}
              </Badge>
              {autoFailed && (
                <Badge className="bg-alert-soft text-alert">
                  Critical criterion missed
                </Badge>
              )}
              {needsReview && (
                <Badge className="bg-review-soft text-review">
                  Needs review
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground text-xs tabular-nums">
              {fmt(total)} of {fmt(max)} points · pass at {fmt(passThreshold)}%
            </p>
          </div>
        </div>
        {summary && <p className="text-sm leading-relaxed">{summary}</p>}
        {autoFailed && (
          <p className="bg-alert-soft text-alert flex items-start gap-2 rounded-lg px-3 py-2 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />A critical
            criterion was missed, so this call scores 0 and an alert was raised.
          </p>
        )}
        <p className="text-muted-foreground text-xs">{provenance}</p>
      </div>

      {sections.map((s) => (
        <div key={s.title} className="grid gap-1">
          <h3 className="text-muted-foreground px-1 text-xs font-medium tracking-wide uppercase">
            {s.title}
          </h3>
          <ul className="bg-card divide-y rounded-xl border">
            {s.rows.map((r) => {
              const v = VERDICT[r.verdict];
              const Icon = v.icon;
              const expanded = open.has(r.key);
              return (
                <li key={r.key}>
                  <button
                    type="button"
                    onClick={() => toggle(r.key)}
                    aria-expanded={expanded}
                    className="hover:bg-muted/50 flex w-full items-start gap-3 px-3 py-2.5 text-left"
                  >
                    <Icon
                      className={cn("mt-0.5 size-4 shrink-0", v.className)}
                      aria-label={v.label}
                    />
                    <span className="grid flex-1 gap-0.5">
                      <span className="text-sm">
                        {r.label}
                        {r.critical && (
                          <span className="text-alert ml-1.5 text-xs">
                            critical
                          </span>
                        )}
                        {r.needsReview && (
                          <span className="text-review ml-1.5 text-xs">
                            unsure
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {r.verdict === "not_applicable"
                        ? "n/a"
                        : `${fmt(r.score)}/${fmt(r.max)}`}
                    </span>
                    <ChevronDown
                      className={cn(
                        "text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform",
                        expanded && "rotate-180",
                      )}
                    />
                  </button>
                  {expanded && (
                    <div className="grid gap-2 px-3 pb-3 pl-10 text-sm">
                      {r.reasoning && (
                        <p className="text-muted-foreground">{r.reasoning}</p>
                      )}
                      {r.evidence && (
                        <blockquote className="border-l-2 pl-3 italic">
                          &ldquo;{r.evidence}&rdquo;
                          {r.startMs != null && (
                            <button
                              type="button"
                              onClick={() => seekTo(r.startMs!)}
                              className="text-brand-ink ml-2 text-xs not-italic underline-offset-2 hover:underline"
                            >
                              at {formatDuration(r.startMs)}
                            </button>
                          )}
                        </blockquote>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
