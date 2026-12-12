import Link from "next/link";
import { TBody, TD, TH, THead, TR, Table } from "@/components/app/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Effect, RecordState } from "@/lib/coaching/records";
import { EffectCell, StateBadge, dayText } from "./coaching-ui";

export type CoachAgentRow = {
  id: string;
  /** The agent's coaching page. */
  href: string;
  name: string;
  team: string | null;
  /** Why the agent is flagged, in the Agent performance wording. */
  reasons: string[];
  /** The criteria they miss most in the period, worst first. */
  weak: { key: string; label: string; rate: number; applicable: number }[];
  qa: number | null;
  calls: number;
  /** An open action or a planned session. */
  inCoaching: boolean;
  stateLabel: string;
  /** "Session 14 Dec 2026 · 2 actions open", or "Not in coaching". */
  coachingLine: string;
};

/** Agents who need coaching (and those being coached), with the criteria responsible. */
export function AgentsToCoachTable({ rows }: { rows: CoachAgentRow[] }) {
  return (
    <Table bare label="Agents who need coaching" className="-mx-4">
      <THead>
        <tr>
          <TH>Agent</TH>
          <TH>Why</TH>
          <TH>Criteria responsible</TH>
          <TH align="right">QA score</TH>
          <TH>Coaching</TH>
          <TH>
            <span className="sr-only">Open</span>
          </TH>
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => (
          <TR key={r.id}>
            <TD className="align-top">
              <Link
                href={r.href}
                className="font-medium underline-offset-2 hover:underline"
              >
                {r.name}
              </Link>
              {r.team && (
                <span className="text-muted-foreground block text-xs">
                  {r.team}
                </span>
              )}
            </TD>
            <TD className="align-top">
              {r.reasons.length ? (
                <span className="flex max-w-64 flex-wrap gap-1">
                  {r.reasons.map((x) => (
                    <Badge
                      key={x}
                      className={cn(
                        /critical/i.test(x)
                          ? "bg-alert-soft text-alert"
                          : "bg-review-soft text-review",
                      )}
                    >
                      {x}
                    </Badge>
                  ))}
                </span>
              ) : (
                <span className="text-muted-foreground text-xs">
                  Nothing flagged now
                </span>
              )}
            </TD>
            <TD className="align-top">
              {r.weak.length ? (
                <ul className="grid gap-1">
                  {r.weak.map((w) => (
                    <li key={w.key} className="grid">
                      <span className="max-w-60 truncate" title={w.label}>
                        {w.label}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        met on {Math.round(w.rate)}% of {w.applicable} calls
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TD>
            <TD align="right" className="align-top">
              {r.qa == null ? "—" : `${Math.round(r.qa)}%`}
              <span className="text-muted-foreground block text-xs">
                {r.calls} call{r.calls === 1 ? "" : "s"}
              </span>
            </TD>
            <TD className="align-top text-xs">
              <StateBadge
                label={r.stateLabel}
                tone={r.inCoaching ? "pass" : "review"}
              />
              <span className="text-muted-foreground mt-1 block">
                {r.coachingLine}
              </span>
            </TD>
            <TD className="text-right align-top">
              <Button size="sm" variant="outline" asChild>
                <Link href={r.href}>
                  Coach<span className="sr-only"> {r.name}</span>
                </Link>
              </Button>
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export type CoachingRecordRow = {
  id: string;
  /** The session page. */
  href: string;
  agent: string;
  /** "held 3 Dec 2026" or "set up 1 Dec 2026". */
  when: string;
  /** The session's focus criteria, by label. */
  areas: string[];
  calls: number;
  /** The first open action (or the first action), and how many more there are. */
  action: string | null;
  moreActions: number;
  agenda: string | null;
  coach: string;
  state: RecordState;
  effect: Effect;
};

/** Coaching records: one row per session, with what was agreed and whether it worked. */
export function CoachingRecordsTable({ rows }: { rows: CoachingRecordRow[] }) {
  return (
    <Table bare label="Coaching records" className="-mx-4">
      <THead>
        <tr>
          <TH>Agent</TH>
          <TH>Improvement area</TH>
          <TH align="right">Example calls</TH>
          <TH>Coaching action</TH>
          <TH>Coach</TH>
          <TH>Due</TH>
          <TH>Status</TH>
          <TH>After coaching</TH>
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => (
          <TR key={r.id}>
            <TD className="align-top">
              <Link
                href={r.href}
                className="font-medium underline-offset-2 hover:underline"
              >
                {r.agent}
              </Link>
              <span className="text-muted-foreground block text-xs whitespace-nowrap">
                Session {r.when}
              </span>
            </TD>
            <TD className="align-top">
              {r.areas.length ? (
                <span className="block max-w-56">
                  {r.areas.slice(0, 2).join(", ")}
                  {r.areas.length > 2 && (
                    <span className="text-muted-foreground">
                      {" "}
                      +{r.areas.length - 2}
                    </span>
                  )}
                </span>
              ) : (
                <span className="text-muted-foreground">General</span>
              )}
            </TD>
            <TD align="right" className="align-top">
              {r.calls || <span className="text-muted-foreground">—</span>}
            </TD>
            <TD className="align-top">
              {r.action ? (
                <span className="block max-w-64">
                  <span className="line-clamp-2">{r.action}</span>
                  {r.moreActions > 0 && (
                    <span className="text-muted-foreground text-xs">
                      +{r.moreActions} more
                    </span>
                  )}
                </span>
              ) : r.agenda ? (
                <span className="text-muted-foreground line-clamp-2 block max-w-64 text-xs">
                  Agenda: {r.agenda}
                </span>
              ) : (
                <span className="text-muted-foreground text-xs">
                  No action yet
                </span>
              )}
            </TD>
            <TD className="align-top whitespace-nowrap">{r.coach}</TD>
            <TD
              className={cn(
                "align-top whitespace-nowrap tabular-nums",
                r.state.overdue && "text-alert font-medium",
              )}
            >
              {r.state.due ? (
                dayText(r.state.due)
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TD>
            <TD className="align-top whitespace-nowrap">
              <StateBadge label={r.state.label} tone={r.state.tone} />
            </TD>
            <TD className="align-top">
              {r.state.label === "Cancelled" ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                <EffectCell effect={r.effect} />
              )}
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}
