import Link from "next/link";
import {
  SortTH,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
} from "@/components/app/data-table";
import type {
  EvaluationSort,
  SortDir,
  StateTone,
} from "@/lib/evaluations/list-params";
import { cn } from "@/lib/utils";

export type EvaluationTableRow = {
  id: string;
  /** The call's audit workspace. */
  href: string;
  shortId: string;
  callLabel: string;
  callDate: string;
  callStamp: string;
  agentName: string | null;
  /** "Inbound support · v3". */
  scorecard: string | null;
  model: string | null;
  evaluatedDate: string;
  evaluatedStamp: string;
  aiPct: number;
  /** The score that counts: the review's when there is one. */
  finalPct: number;
  passed: boolean;
  critical: boolean;
  /** False for earlier versions (superseded or not applied), which no longer count. */
  counts: boolean;
  stateLabel: string;
  stateDetail: string | null;
  tone: StateTone;
  reviewer: string | null;
  reviewedDate: string | null;
  reviewedStamp: string | null;
};

const TONE: Record<StateTone, string> = {
  neutral: "bg-muted text-foreground",
  review: "bg-review-soft text-review",
  alert: "bg-alert-soft text-alert",
  pass: "bg-pass-soft text-pass",
  muted: "bg-muted text-muted-foreground",
};

const pctText = (v: number) => `${Math.round(v)}%`;

/** Every AI evaluation in view, newest first unless sorted otherwise; each opens its call. */
export function EvaluationsTable({
  rows,
  sort,
  dir,
  sortHrefs,
  emptyMessage,
}: {
  rows: EvaluationTableRow[];
  sort: EvaluationSort;
  dir: SortDir;
  sortHrefs: Record<EvaluationSort, string>;
  emptyMessage: string;
}) {
  return (
    <Table label="AI evaluations">
      <THead>
        <tr>
          <TH>Call</TH>
          <SortTH
            label="Agent"
            active={sort === "agent"}
            dir={dir}
            href={sortHrefs.agent}
          />
          <TH>Scorecard</TH>
          <SortTH
            label="Evaluated"
            active={sort === "date"}
            dir={dir}
            href={sortHrefs.date}
          />
          <SortTH
            label="Score"
            align="right"
            active={sort === "score"}
            dir={dir}
            href={sortHrefs.score}
          />
          <TH>Review</TH>
        </tr>
      </THead>
      <TBody>
        {rows.length === 0 ? (
          <tr>
            <td
              colSpan={6}
              className="text-muted-foreground px-4 py-10 text-center"
            >
              {emptyMessage}
            </td>
          </tr>
        ) : (
          rows.map((r) => (
            <TR key={r.id}>
              <TD className="min-w-48">
                <Link
                  href={r.href}
                  className="text-foreground block max-w-64 truncate font-medium underline-offset-2 hover:underline"
                  title={r.callLabel}
                >
                  {r.callLabel}
                </Link>
                <span className="text-muted-foreground block text-xs whitespace-nowrap">
                  <span className="font-mono">{r.shortId}</span> · Call on{" "}
                  <time title={r.callStamp}>{r.callDate}</time>
                </span>
              </TD>
              <TD className="whitespace-nowrap">
                {r.agentName ?? (
                  <span className="text-muted-foreground">No agent</span>
                )}
              </TD>
              <TD className="min-w-40">
                <span className="block">{r.scorecard ?? "—"}</span>
                {r.model && (
                  <span className="text-muted-foreground block text-xs">
                    {r.model}
                  </span>
                )}
              </TD>
              <TD className="whitespace-nowrap">
                <time title={r.evaluatedStamp}>{r.evaluatedDate}</time>
              </TD>
              <TD align="right" className="whitespace-nowrap">
                <Score row={r} />
              </TD>
              <TD className="min-w-44">
                <span className="grid justify-items-start gap-0.5">
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
                      TONE[r.tone],
                    )}
                  >
                    {r.stateLabel}
                  </span>
                  {(r.stateDetail || r.reviewer) && (
                    <span className="text-muted-foreground block max-w-60 text-xs leading-snug">
                      {r.stateDetail}
                      {r.reviewer && (
                        <>
                          {r.stateDetail ? " · " : ""}
                          {r.reviewer}
                          {r.reviewedDate && (
                            <>
                              ,{" "}
                              <time title={r.reviewedStamp ?? undefined}>
                                {r.reviewedDate}
                              </time>
                            </>
                          )}
                        </>
                      )}
                    </span>
                  )}
                </span>
              </TD>
            </TR>
          ))
        )}
      </TBody>
    </Table>
  );
}

/**
 * The score that counts, green when it passed and red when it failed; a reviewed score also shows
 * the AI's own. Earlier versions show the AI's score in grey: it no longer counts.
 */
function Score({ row }: { row: EvaluationTableRow }) {
  if (!row.counts)
    return (
      <span
        className="text-muted-foreground tabular-nums"
        title="The AI's score for this version, which no longer counts"
      >
        {pctText(row.aiPct)}
      </span>
    );
  const changed = Math.abs(row.finalPct - row.aiPct) >= 0.05;
  return (
    <span className="inline-grid justify-items-end gap-0.5">
      <span className="inline-flex items-center gap-1.5">
        {row.critical && (
          <span
            className="bg-alert-soft text-alert rounded px-1.5 py-0.5 text-[11px] font-medium"
            title="A critical criterion or compliance rule failed"
          >
            Critical
          </span>
        )}
        <span
          className={cn(
            "font-medium tabular-nums",
            row.passed ? "text-pass" : "text-alert",
          )}
          title={row.passed ? "Passed" : "Failed"}
        >
          {pctText(row.finalPct)}
        </span>
      </span>
      {changed && (
        <span className="text-muted-foreground text-xs tabular-nums">
          AI {pctText(row.aiPct)}
        </span>
      )}
    </span>
  );
}
