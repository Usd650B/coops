"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { VERDICT } from "@/components/app/verdict";
import { cn } from "@/lib/utils";
import { fmt, type AuditCriterion } from "@/lib/calls/audit-view";
import { TimeLink } from "./recording";

/**
 * Every scorecard criterion's verdict, points and the AI's reason, grouped by section.
 * Results that lost points (or that a reviewer changed) start open. Quotes from the call are
 * never shown; a time plays the recording from where the result was found.
 */
export function CriteriaList({
  criteria,
  playable,
}: {
  criteria: AuditCriterion[];
  playable: boolean;
}) {
  const sections = useMemo(() => {
    const out: { title: string; rows: AuditCriterion[] }[] = [];
    let last = -1;
    for (const c of criteria) {
      if (c.sectionIndex !== last) {
        out.push({ title: c.section, rows: [] });
        last = c.sectionIndex;
      }
      out.at(-1)!.rows.push(c);
    }
    return out;
  }, [criteria]);
  const [open, setOpen] = useState<Set<string>>(
    () =>
      new Set(
        criteria
          .filter(
            (c) =>
              c.verdict !== "met" || (c.aiVerdict && c.aiVerdict !== c.verdict),
          )
          .map((c) => c.key),
      ),
  );
  const allOpen = open.size === criteria.length;
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
          onClick={() =>
            setOpen(allOpen ? new Set() : new Set(criteria.map((c) => c.key)))
          }
        >
          {allOpen ? "Hide all reasons" : "Show all reasons"}
        </button>
      </div>
      {sections.map((s, i) => (
        <div key={`${i}-${s.title}`} className="grid gap-1">
          <h4 className="text-muted-foreground px-1 text-xs font-medium tracking-wide uppercase">
            {s.title}
          </h4>
          <ul className="divide-y rounded-md border">
            {s.rows.map((r) => {
              const v = VERDICT[r.verdict];
              const Icon = v.icon;
              const expanded = open.has(r.key);
              const changed = r.aiVerdict && r.aiVerdict !== r.verdict;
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
                    <span className="flex-1 text-sm">
                      {r.label}
                      {r.critical && (
                        <span className="text-alert ml-1.5 text-xs">
                          critical
                        </span>
                      )}
                      {r.needsReview && (
                        <span className="text-review ml-1.5 text-xs">
                          AI unsure
                        </span>
                      )}
                      {changed && (
                        <span className="text-muted-foreground ml-1.5 text-xs">
                          changed by a reviewer
                        </span>
                      )}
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
                      aria-hidden="true"
                    />
                  </button>
                  {expanded && (
                    <div className="grid gap-1.5 px-3 pb-3 pl-10 text-sm">
                      {changed && (
                        <p className="text-muted-foreground text-xs">
                          The AI said{" "}
                          {VERDICT[r.aiVerdict!].label.toLowerCase()}; a
                          reviewer changed it to {v.label.toLowerCase()}.
                        </p>
                      )}
                      {r.requirement && (
                        <p className="text-xs">
                          <span className="text-muted-foreground">
                            Required by{" "}
                          </span>
                          <span className="font-medium">
                            {r.source === "Scorecard" || !r.source
                              ? "your scorecard"
                              : r.source}
                          </span>
                          <span className="text-muted-foreground">: </span>
                          {r.requirement}
                        </p>
                      )}
                      {r.reasoning ? (
                        <p className="text-muted-foreground">{r.reasoning}</p>
                      ) : (
                        <p className="text-muted-foreground text-xs">
                          No reason was recorded.
                        </p>
                      )}
                      {r.startMs != null && (
                        <p className="text-xs">
                          <span className="text-muted-foreground">
                            In the recording at{" "}
                          </span>
                          <TimeLink ms={r.startMs} playable={playable} />
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
