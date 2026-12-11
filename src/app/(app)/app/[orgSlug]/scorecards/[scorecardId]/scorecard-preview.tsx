import { ShieldCheck, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  AREA_LABELS,
  type CriterionType,
  type CriticalRule,
  type PerformanceArea,
} from "@/lib/scorecards/definition";
import { SeverityBadge } from "@/components/app/compliance-badges";
import type { ComplianceSeverity } from "@/lib/supabase/database.types";

export type PreviewCriterion = {
  key: string;
  label: string;
  guidance: string;
  points: number;
  type: CriterionType;
  critical: boolean;
  allow_na: boolean;
};

export type PreviewSection = {
  title: string;
  area: PerformanceArea | null;
  criteria: PreviewCriterion[];
};

export type PreviewRule = {
  id: string;
  title: string;
  severity: ComplianceSeverity;
  failsCall: boolean;
};

/**
 * The evaluation report a call scored with this scorecard gets, drawn from the draft: the same
 * order, categories, points and rules, with the results left blank. No sample scores are shown.
 */
export function ScorecardPreview({
  name,
  passThreshold,
  criticalRule,
  sections,
  rules,
}: {
  name: string;
  passThreshold: number;
  criticalRule: CriticalRule;
  sections: PreviewSection[];
  rules: PreviewRule[];
}) {
  const total = sections.reduce(
    (n, s) => n + s.criteria.reduce((a, c) => a + (c.points || 0), 0),
    0,
  );
  const needed = Math.ceil((total * passThreshold) / 100);
  const critical = sections.flatMap((s) =>
    s.criteria.filter((c) => c.critical),
  );

  return (
    <div className="bg-card mx-auto grid max-w-3xl overflow-hidden rounded-lg border">
      <div className="bg-muted/40 text-muted-foreground border-b px-5 py-2 text-xs">
        Preview of the evaluation report for a call scored with{" "}
        <span className="text-foreground font-medium">
          {name || "this scorecard"}
        </span>
        . Results appear once a call is audited.
      </div>

      {/* Overall */}
      <div className="grid gap-4 border-b px-5 py-4 sm:grid-cols-3">
        <div>
          <p className="text-muted-foreground text-xs">Overall score</p>
          <p className="text-muted-foreground/60 mt-1 text-3xl font-semibold tabular-nums">
            —%
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">QA status</p>
          <p className="mt-1.5 text-sm">
            Passes at {passThreshold}% or more
            <span className="text-muted-foreground block text-xs">
              {needed} of {total} points
            </span>
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Critical failures</p>
          <p className="mt-1.5 text-sm">
            {critical.length === 0 ? (
              <span className="text-muted-foreground">None set</span>
            ) : (
              <>
                {critical.length} critical{" "}
                {critical.length === 1 ? "criterion" : "criteria"}
                <span className="text-muted-foreground block text-xs">
                  {criticalRule === "zero_score"
                    ? "A miss fails the call and scores it 0"
                    : "A miss fails the call; the score is kept"}
                </span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* Categories */}
      <div className="grid gap-5 px-5 py-4">
        <h3 className="text-sm font-medium">Category scores</h3>
        {sections.map((s, i) => {
          const pts = s.criteria.reduce((a, c) => a + (c.points || 0), 0);
          return (
            <section key={i} className="grid gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {s.title || `Section ${i + 1}`}
                  </p>
                  {s.area && (
                    <p className="text-muted-foreground text-xs">
                      Counts toward {AREA_LABELS[s.area].toLowerCase()}
                    </p>
                  )}
                </div>
                <p className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  — / {pts} pts
                  {total > 0 &&
                    ` · ${Math.round((pts / total) * 100)}% of score`}
                </p>
              </div>
              <ul className="divide-y rounded-md border">
                {s.criteria.map((c) => (
                  <li key={c.key} className="grid gap-1 px-3 py-2.5">
                    <div className="flex items-start gap-3">
                      <span className="flex-1 text-sm">
                        {c.label || "Unnamed criterion"}
                      </span>
                      {c.critical && (
                        <Badge
                          variant="secondary"
                          className="bg-alert-soft text-alert"
                        >
                          Critical
                        </Badge>
                      )}
                      <span className="text-muted-foreground w-16 shrink-0 text-right text-xs tabular-nums">
                        — / {c.points || 0}
                      </span>
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {c.type === "scale"
                        ? "Met, partly met or not met"
                        : "Met or not met"}
                      {c.allow_na
                        ? ", or not applicable (left out of the total)"
                        : ""}
                      . The report gives the reason and the recording time.
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {/* Compliance */}
      <div className="grid gap-2 border-t px-5 py-4">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <ShieldCheck className="text-muted-foreground size-4" aria-hidden />
          Compliance checks
          <span className="text-muted-foreground font-normal">
            ({rules.length})
          </span>
        </h3>
        {rules.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No compliance rules apply. Add rules on the Compliance page.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {rules.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1">{r.title}</span>
                <SeverityBadge severity={r.severity} />
                {r.failsCall && (
                  <span className="text-alert inline-flex items-center gap-1 text-xs">
                    <TriangleAlert className="size-3.5" aria-hidden /> Fails the
                    call
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-muted-foreground border-t px-5 py-3 text-xs">
        The report also lists the AI&apos;s observations and coaching
        recommendations. A QA reviewer can adjust any score, with a reason; the
        AI&apos;s original result is kept.
      </p>
    </div>
  );
}
