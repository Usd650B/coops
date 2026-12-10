"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCheck,
  ChevronDown,
  CircleAlert,
  MessageSquareWarning,
} from "lucide-react";
import { VERDICT } from "@/components/app/verdict";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDuration } from "@/lib/calls/files";
import { cn } from "@/lib/utils";
import {
  acknowledgeScore,
  raiseDispute,
  withdrawDispute,
} from "@/app/(app)/reviews-actions";
import type {
  CriterionVerdict,
  DisputeStatus,
} from "@/lib/supabase/database.types";

export type DisputeView = {
  id: string;
  comment: string;
  status: DisputeStatus;
  resolution: string | null;
  by: string;
  mine: boolean;
  /** Raised against the score shown (false = an earlier score, kept for history). */
  current: boolean;
};

export type ScoreRow = {
  key: string;
  label: string;
  critical: boolean;
  score: number;
  max: number;
  verdict: CriterionVerdict;
  reasoning: string | null;
  /** Where the rule applied comes from: "Scorecard" or a reference document's title. */
  source?: string | null;
  requirement?: string | null;
  evidence: string | null;
  startMs: number | null;
  needsReview: boolean;
  /** On a reviewed score: the AI's verdict, when the reviewer changed it. */
  aiVerdict?: CriterionVerdict | null;
  disputes?: DisputeView[];
};

export type ScoreSection = { title: string; rows: ScoreRow[] };

const DISPUTE_STATUS: Record<DisputeStatus, string> = {
  open: "Waiting for a reviewer",
  upheld: "Upheld",
  rejected: "Not upheld",
  withdrawn: "Withdrawn",
};

/** Asks the transcript player to jump to a moment in the call. */
export function seekTo(ms: number) {
  window.dispatchEvent(new CustomEvent("coops:seek", { detail: ms }));
}

export function fmt(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function ScorePanel({
  callId,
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
  reviewed,
  agent,
  acknowledgedAt,
}: {
  callId: string;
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
  reviewed: boolean;
  /** Set when the viewer is the agent on this call. */
  agent?: { canDispute: boolean };
  acknowledgedAt: string | null;
}) {
  const [open, setOpen] = useState<Set<string>>(
    () =>
      new Set(
        sections.flatMap((s) =>
          s.rows
            .filter(
              (r) =>
                r.verdict !== "met" ||
                r.disputes?.length ||
                (r.aiVerdict && r.aiVerdict !== r.verdict),
            )
            .map((r) => r.key),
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
              {reviewed && (
                <Badge variant="secondary">Checked by a reviewer</Badge>
              )}
              {autoFailed && (
                <Badge className="bg-alert-soft text-alert">
                  Critical criterion missed
                </Badge>
              )}
              {needsReview && !reviewed && (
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
        {summary && (
          <p className="text-sm leading-relaxed whitespace-pre-line">
            {summary}
          </p>
        )}
        {autoFailed && (
          <p className="bg-alert-soft text-alert flex items-start gap-2 rounded-lg px-3 py-2 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />A critical
            criterion was missed, so this call scores 0 and an alert was raised.
          </p>
        )}
        <p className="text-muted-foreground text-xs">{provenance}</p>
        <Acknowledgement
          callId={callId}
          acknowledgedAt={acknowledgedAt}
          isAgent={Boolean(agent)}
        />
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
              const openDispute = r.disputes?.find(
                (d) => d.status === "open" && d.current,
              );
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
                        {openDispute && (
                          <span className="text-review ml-1.5 text-xs">
                            disputed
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
                      {r.aiVerdict && r.aiVerdict !== r.verdict && (
                        <p className="text-muted-foreground text-xs">
                          The AI said {VERDICT[r.aiVerdict].label.toLowerCase()}
                          ; a reviewer changed it.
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
                      {r.disputes?.map((d) => (
                        <DisputeNote key={d.id} dispute={d} />
                      ))}
                      {agent?.canDispute && !openDispute && (
                        <DisputeForm callId={callId} criterionKey={r.key} />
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

function Acknowledgement({
  callId,
  acknowledgedAt,
  isAgent,
}: {
  callId: string;
  acknowledgedAt: string | null;
  isAgent: boolean;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  if (acknowledgedAt)
    return (
      <p className="text-pass flex items-center gap-1.5 text-xs">
        <CheckCheck className="size-3.5" />
        {isAgent
          ? "You acknowledged this score"
          : "The agent acknowledged this score"}{" "}
        on{" "}
        {new Date(acknowledgedAt).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
        })}
      </p>
    );
  if (!isAgent) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 border-t pt-3">
      <p className="text-muted-foreground flex-1 text-sm">
        Read through the feedback below. If a criterion looks wrong, open it to
        dispute it.
      </p>
      <Button
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await acknowledgeScore(callId);
            if (res.ok) toast.success(res.message);
            else toast.error(res.message);
            router.refresh();
          })
        }
      >
        <CheckCheck /> I&apos;ve read this
      </Button>
    </div>
  );
}

function DisputeNote({ dispute: d }: { dispute: DisputeView }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div
      className={cn(
        "grid gap-1 rounded-lg border px-3 py-2 text-xs",
        d.status === "open"
          ? "bg-review-soft border-transparent"
          : "bg-muted/40",
      )}
    >
      <p className="flex items-center gap-1.5 font-medium">
        <MessageSquareWarning className="size-3.5" />
        {d.mine ? "You disputed this" : `${d.by} disputed this`}
        {!d.current && " (on an earlier score)"} · {DISPUTE_STATUS[d.status]}
      </p>
      <p className="text-sm whitespace-pre-line">&ldquo;{d.comment}&rdquo;</p>
      {d.resolution && (
        <p className="text-muted-foreground">Reviewer: {d.resolution}</p>
      )}
      {d.mine && d.status === "open" && (
        <div>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await withdrawDispute(d.id);
                if (res.ok) toast.success(res.message);
                else toast.error(res.message);
                router.refresh();
              })
            }
          >
            Withdraw
          </Button>
        </div>
      )}
    </div>
  );
}

function DisputeForm({
  callId,
  criterionKey,
}: {
  callId: string;
  criterionKey: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!editing)
    return (
      <div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          onClick={() => setEditing(true)}
        >
          Dispute this
        </Button>
      </div>
    );
  const id = `dispute-${criterionKey}`;
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-xs font-medium">
        Why do you disagree? Point to the moment in the call if you can.
      </label>
      <Textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={3}
        autoFocus
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={pending || text.trim().length < 5}
          onClick={() =>
            start(async () => {
              const res = await raiseDispute(callId, criterionKey, text);
              if (res.ok) {
                toast.success(res.message);
                setEditing(false);
                setText("");
              } else toast.error(res.message);
              router.refresh();
            })
          }
        >
          Send dispute
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setEditing(false)}
          disabled={pending}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
