"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MessageSquareWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { scoreEvaluation, type Definition } from "@/lib/scorecards/definition";
import {
  allowedVerdicts,
  changedFromBase,
  reviewJudgements,
  validateReview,
  type BaseScore,
  type ReviewInput,
} from "@/lib/reviews/review";
import { submitReview } from "@/app/(app)/reviews-actions";
import { submitCalibration } from "@/app/(app)/calibration-actions";
import type { CriterionVerdict } from "@/lib/supabase/database.types";
import { fmt } from "@/lib/calls/audit-view";
import { seekTo } from "./recording";
import { VERDICT } from "@/components/app/verdict";
import { formatDuration } from "@/lib/calls/files";

export type OpenDispute = {
  id: string;
  criterionKey: string;
  comment: string;
  by: string;
};

type Decision = { decision: "upheld" | "rejected" | null; note: string };
type FormInput = Omit<ReviewInput, "verdict"> & {
  verdict: CriterionVerdict | null;
};

export type ReviewTarget =
  | { kind: "review"; baseEvaluationId: string }
  /** Blind scoring for a calibration session: nothing is prefilled. */
  | { kind: "calibration"; sessionId: string; doneHref: string };

export function ReviewForm({
  orgSlug,
  callId,
  target,
  baseLabel,
  definition,
  passThreshold,
  base,
  summary,
  disputes,
}: {
  orgSlug: string;
  callId: string;
  target: ReviewTarget;
  /** "the AI" or "a reviewer": who gave the score being revised. */
  baseLabel: string;
  definition: Definition;
  passThreshold: number;
  base: BaseScore[];
  summary: string | null;
  disputes: OpenDispute[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const baseByKey = useMemo(() => new Map(base.map((b) => [b.key, b])), [base]);
  const blind = target.kind === "calibration";
  const cancelHref =
    target.kind === "calibration"
      ? target.doneHref
      : `/app/${orgSlug}/calls/${callId}`;
  const [inputs, setInputs] = useState<Record<string, FormInput>>(() =>
    Object.fromEntries(
      definition.sections.flatMap((s) =>
        s.criteria.map((c) => {
          const b = baseByKey.get(c.key);
          return [
            c.key,
            {
              key: c.key,
              verdict: blind ? null : (b?.verdict ?? null),
              points: b?.verdict === "partial" ? b.score : null,
              comment: null,
            },
          ];
        }),
      ),
    ),
  );
  const [overall, setOverall] = useState(summary ?? "");
  const [decisions, setDecisions] = useState<Record<string, Decision>>(() =>
    Object.fromEntries(
      disputes.map((d) => [d.id, { decision: null, note: "" }]),
    ),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const all = Object.values(inputs);
  const list = all.filter((i): i is ReviewInput => i.verdict !== null);
  const remaining = all.length - list.length;
  const result = useMemo(
    () =>
      scoreEvaluation(definition, passThreshold, reviewJudgements(list, base)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inputs, definition, passThreshold, base],
  );
  const changed = list.filter((i) =>
    changedFromBase(i, baseByKey.get(i.key)),
  ).length;

  const set = (key: string, patch: Partial<FormInput>) => {
    setInputs((prev) => ({ ...prev, [key]: { ...prev[key]!, ...patch } }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const submit = () => {
    // Every change needs a reason (not in blind calibration scoring).
    const local = validateReview(definition, list, blind ? undefined : base);
    for (const d of disputes)
      if (!decisions[d.id]?.decision)
        local[d.criterionKey] = "Uphold or reject the agent's dispute";
    if (Object.keys(local).length) {
      setErrors(local);
      toast.error("Check the highlighted criteria.");
      document
        .getElementById(`crit-${Object.keys(local)[0]}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const criteria = list.map((i) => ({
      ...i,
      comment: i.comment?.trim() || null,
    }));
    if (target.kind === "calibration") {
      start(async () => {
        const res = await submitCalibration(target.sessionId, callId, {
          summary: overall.trim() || null,
          criteria,
        });
        if (!res.ok) {
          setErrors(res.errors ?? {});
          toast.error(res.message);
          return;
        }
        toast.success(res.message);
        router.push(target.doneHref);
      });
      return;
    }
    const baseEvaluationId = target.baseEvaluationId;
    start(async () => {
      const res = await submitReview(callId, {
        baseEvaluationId,
        summary: overall.trim() || null,
        criteria,
        disputes: disputes.map((d) => ({
          id: d.id,
          decision: decisions[d.id]!.decision!,
          note: decisions[d.id]!.note.trim() || null,
        })),
      });
      if (!res.ok) {
        setErrors(res.errors ?? {});
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.push(`/app/${orgSlug}/calls/${callId}`);
      router.refresh();
    });
  };

  return (
    <section aria-labelledby="review-heading" className="grid gap-4">
      <div className="bg-card sticky top-[4.5rem] z-10 grid gap-2 rounded-lg border p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="grid">
            <h2 id="review-heading" className="text-muted-foreground text-xs">
              {blind ? "Your calibration score" : "Your review"}
            </h2>
            <p
              className={cn(
                "text-3xl font-semibold tabular-nums",
                remaining
                  ? "text-muted-foreground"
                  : result.passed
                    ? "text-pass"
                    : "text-alert",
              )}
              aria-live="polite"
            >
              {remaining ? "—" : `${fmt(result.pct)}%`}
            </p>
          </div>
          <p className="text-muted-foreground flex-1 text-xs">
            {remaining ? (
              `${remaining} of ${all.length} criteria still to score.`
            ) : (
              <>
                {result.passed ? "Pass" : "Fail"}
                {result.autoFailed && " · critical criterion missed"} ·{" "}
                {fmt(result.total)} of {fmt(result.max)} points
              </>
            )}
            {!blind && (
              <>
                <br />
                {changed === 0
                  ? `Same verdicts as ${baseLabel} so far.`
                  : `${changed} verdict${changed === 1 ? "" : "s"} changed from ${baseLabel}.`}
              </>
            )}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" asChild>
              <Link href={cancelHref}>Cancel</Link>
            </Button>
            <Button onClick={submit} disabled={pending}>
              {pending ? "Saving…" : blind ? "Save score" : "Save review"}
            </Button>
          </div>
        </div>
        {errors[""] && <p className="text-alert text-sm">{errors[""]}</p>}
      </div>

      <p className="text-muted-foreground text-sm">
        {blind
          ? "Score this call on your own: the AI's score and other reviewers' scores stay hidden until the results are shown. Listen to the call below."
          : `Each criterion starts at ${baseLabel}'s verdict. Change what you disagree with and say why: a reason is required for every change, and the agent sees it. Your score becomes the call's score; ${baseLabel}'s stays on record with your name and the time.`}
      </p>

      {definition.sections.map((s) => (
        <div key={s.title} className="grid gap-1">
          <h3 className="text-muted-foreground px-1 text-xs font-medium tracking-wide uppercase">
            {s.title}
          </h3>
          <ul className="bg-card divide-y rounded-xl border">
            {s.criteria.map((c) => {
              const i = inputs[c.key]!;
              const b = baseByKey.get(c.key);
              const dispute = disputes.find((d) => d.criterionKey === c.key);
              const err = errors[c.key];
              const differs =
                !blind &&
                !!b &&
                i.verdict !== null &&
                changedFromBase({ verdict: i.verdict, points: i.points }, b);
              return (
                <li
                  key={c.key}
                  id={`crit-${c.key}`}
                  className={cn(
                    "grid gap-2 px-3 py-3",
                    err && "bg-alert-soft/40",
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="grid gap-0.5">
                      <p className="text-sm font-medium">
                        {c.label}
                        {c.critical && (
                          <span className="text-alert ml-1.5 text-xs font-normal">
                            critical
                          </span>
                        )}
                        <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                          {c.points} pt{c.points === 1 ? "" : "s"}
                        </span>
                      </p>
                      {c.guidance && (
                        <p className="text-muted-foreground text-xs">
                          {c.guidance}
                        </p>
                      )}
                    </div>
                    <div
                      role="radiogroup"
                      aria-label={`Verdict for ${c.label}`}
                      className="flex flex-wrap gap-1"
                    >
                      {allowedVerdicts(c).map((v) => (
                        <VerdictButton
                          key={v}
                          verdict={v}
                          selected={i.verdict === v}
                          fromBase={!blind && b?.verdict === v}
                          onClick={() =>
                            set(c.key, {
                              verdict: v,
                              points:
                                v === "partial"
                                  ? (i.points ?? Math.round(c.points / 2))
                                  : null,
                            })
                          }
                        />
                      ))}
                    </div>
                  </div>

                  {i.verdict === "partial" && (
                    <label className="flex items-center gap-2 text-xs">
                      Points given
                      <Input
                        type="number"
                        min={0.5}
                        max={c.points - 0.5}
                        step={0.5}
                        value={i.points ?? ""}
                        onChange={(e) =>
                          set(c.key, {
                            points:
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                          })
                        }
                        className="h-8 w-20"
                      />
                      of {c.points}
                    </label>
                  )}

                  {!blind && b && (b.reasoning || b.start_ms != null) && (
                    <div className="text-muted-foreground grid gap-1 border-l-2 pl-3 text-xs">
                      <p>
                        <span className="font-medium">
                          {baseLabel === "the AI" ? "AI" : "Reviewer"}:{" "}
                          {VERDICT[b.verdict].label.toLowerCase()}.
                        </span>{" "}
                        {b.reasoning}
                      </p>
                      {b.start_ms != null && (
                        <p>
                          In the recording at{" "}
                          <button
                            type="button"
                            onClick={() => seekTo(b.start_ms!)}
                            className="text-brand-ink tabular-nums underline-offset-2 hover:underline"
                          >
                            {formatDuration(b.start_ms)}
                          </button>
                        </p>
                      )}
                    </div>
                  )}

                  {dispute && (
                    <DisputeDecision
                      dispute={dispute}
                      value={decisions[dispute.id]!}
                      onChange={(d) => {
                        setDecisions((prev) => ({ ...prev, [dispute.id]: d }));
                        if (d.decision)
                          setErrors((prev) => {
                            const next = { ...prev };
                            delete next[c.key];
                            return next;
                          });
                      }}
                    />
                  )}

                  {(differs || i.comment !== null || dispute) && (
                    <Textarea
                      aria-label={`Comment on ${c.label}`}
                      placeholder={
                        differs
                          ? "Why you changed it (required; the agent sees this)"
                          : "Comment (optional)"
                      }
                      value={i.comment ?? ""}
                      onChange={(e) => set(c.key, { comment: e.target.value })}
                      maxLength={2000}
                      rows={2}
                      className="text-sm"
                    />
                  )}
                  {!differs && i.comment === null && !dispute && (
                    <div>
                      <button
                        type="button"
                        className="text-muted-foreground text-xs underline-offset-2 hover:underline"
                        onClick={() => set(c.key, { comment: "" })}
                      >
                        Add a comment
                      </button>
                    </div>
                  )}
                  {err && <p className="text-alert text-xs">{err}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div className="grid gap-1.5">
        <label htmlFor="review-summary" className="text-sm font-medium">
          Overall feedback
        </label>
        <Textarea
          id="review-summary"
          value={overall}
          onChange={(e) => setOverall(e.target.value)}
          maxLength={2000}
          rows={4}
          placeholder="What went well, and the one thing to work on next."
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" asChild>
          <Link href={cancelHref}>Cancel</Link>
        </Button>
        <Button onClick={submit} disabled={pending}>
          {pending ? "Saving…" : blind ? "Save score" : "Save review"}
        </Button>
      </div>
    </section>
  );
}

function VerdictButton({
  verdict,
  selected,
  fromBase,
  onClick,
}: {
  verdict: CriterionVerdict;
  selected: boolean;
  fromBase: boolean;
  onClick: () => void;
}) {
  const v = VERDICT[verdict];
  const Icon = v.icon;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs whitespace-nowrap transition-colors",
        selected
          ? "border-foreground bg-foreground/5 font-medium"
          : "text-muted-foreground hover:bg-muted",
        fromBase && !selected && "border-dashed",
      )}
    >
      <Icon className={cn("size-3.5", selected && v.className)} />
      {v.label}
      {fromBase && <span className="sr-only"> (original verdict)</span>}
    </button>
  );
}

function DisputeDecision({
  dispute,
  value,
  onChange,
}: {
  dispute: OpenDispute;
  value: Decision;
  onChange: (d: Decision) => void;
}) {
  return (
    <div className="bg-review-soft grid gap-2 rounded-lg px-3 py-2 text-xs">
      <p className="flex items-center gap-1.5 font-medium">
        <MessageSquareWarning className="size-3.5" />
        {dispute.by} disputed this
      </p>
      <p className="text-sm whitespace-pre-line">
        &ldquo;{dispute.comment}&rdquo;
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Decision" className="flex gap-1">
          {(
            [
              ["upheld", "Uphold"],
              ["rejected", "Reject"],
            ] as const
          ).map(([d, label]) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={value.decision === d}
              onClick={() => onChange({ ...value, decision: d })}
              className={cn(
                "bg-background h-7 rounded-md border px-2.5",
                value.decision === d && "border-foreground font-medium",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-muted-foreground">
          {value.decision === "upheld"
            ? "Change the verdict above if the agent is right."
            : value.decision === "rejected"
              ? "Say why below; the agent sees it."
              : null}
        </span>
      </div>
      <Input
        aria-label="Reply to the agent"
        placeholder="Reply to the agent"
        value={value.note}
        onChange={(e) => onChange({ ...value, note: e.target.value })}
        maxLength={1000}
        className="bg-background h-8 text-sm"
      />
    </div>
  );
}
