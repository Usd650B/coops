"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Volume2,
  X,
} from "lucide-react";
import { inspectCall, type CallInspection } from "@/app/(app)/overview-actions";
import { getCallAudioUrl } from "@/app/(app)/calls-actions";
import { Button } from "@/components/ui/button";
import { TIER_CHIP, TIER_FILL, tierLabel, tierOf } from "@/lib/analytics/tiers";
import { cn } from "@/lib/utils";

const fmtDuration = (ms: number | null) => {
  if (ms == null) return "—";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The Overview's quick inspector: a panel that slides in from the right over a dimmed page, with
 * the recording, the summary and the rubric of one audited call, and a link to the full audit.
 * Escape, the close button or a click on the backdrop closes it.
 */
export function CallDrawer({
  orgSlug,
  callId,
  onClose,
}: {
  orgSlug: string;
  callId: string | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<CallInspection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [tab, setTab] = useState<"summary" | "rubric">("summary");
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!callId) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    setData(null);
    setError(null);
    setTab("summary");
    startLoading(async () => {
      const res = await inspectCall(orgSlug, callId);
      if (res.ok) setData(res.call);
      else setError(res.message);
    });
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      returnFocus.current?.focus();
    };
  }, [callId, orgSlug, onClose]);

  if (!callId) return null;
  const tier = tierOf(data?.score);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close the call inspector"
        className="bg-ink/35 absolute inset-0 backdrop-blur-[1.5px]"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="call-drawer-title"
        tabIndex={-1}
        className="bg-card animate-in slide-in-from-right relative flex h-full w-full max-w-[34rem] flex-col border-l shadow-2xl outline-none duration-200"
      >
        <header className="flex items-start justify-between gap-4 border-b px-5 py-4">
          <div className="grid min-w-0 gap-0.5">
            <p className="text-muted-foreground text-xs">Call inspector</p>
            <h2
              id="call-drawer-title"
              className="truncate text-[0.9375rem] font-medium"
            >
              {data?.name ?? (error ? "Call unavailable" : "Loading call…")}
            </h2>
            {data && (
              <p className="text-muted-foreground text-xs">
                {[
                  data.agent ?? "No agent",
                  new Date(data.at).toLocaleString("en-GB", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                  fmtDuration(data.durationMs),
                  data.languages.join(", ").toUpperCase() || null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 shrink-0"
            onClick={onClose}
            aria-label="Close"
          >
            <X />
          </Button>
        </header>

        <div className="flex-1 overflow-y-auto">
          {loading && !data && (
            <div className="text-muted-foreground flex items-center gap-2 px-5 py-10 text-sm">
              <Loader2 className="size-4 animate-spin" /> Loading the audit…
            </div>
          )}
          {error && (
            <p className="text-alert px-5 py-10 text-sm" role="alert">
              {error}
            </p>
          )}
          {data && (
            <div className="grid gap-5 px-5 py-5">
              <div className="flex items-center gap-4">
                <ScoreRing score={data.score} />
                <div className="grid gap-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    {tier && (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-medium",
                          TIER_CHIP[tier],
                        )}
                      >
                        {tierLabel(tier)}
                      </span>
                    )}
                    {data.autoFailed && (
                      <span className="bg-alert-soft text-alert rounded-full px-2 py-0.5 text-xs font-medium">
                        Critical failure
                      </span>
                    )}
                    {data.complianceFailed && (
                      <span className="bg-alert-soft text-alert inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium">
                        <ShieldAlert className="size-3" /> Compliance breach
                      </span>
                    )}
                    {data.needsReview && (
                      <span className="bg-review-soft text-review rounded-full px-2 py-0.5 text-xs font-medium">
                        Needs review
                      </span>
                    )}
                  </div>
                  {data.autoFailed &&
                    data.earned != null &&
                    data.earned !== data.score && (
                      <p className="text-muted-foreground text-xs">
                        Scored {Math.round(data.earned)}% before the critical
                        rule applied.
                      </p>
                    )}
                  {data.sentiment && (
                    <p className="text-muted-foreground text-xs">
                      Customer sentiment:{" "}
                      <span className="text-foreground capitalize">
                        {data.sentiment}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {data.hasAudio && <AudioBar callId={data.id} />}

              <div
                role="tablist"
                aria-label="Audit detail"
                className="bg-muted inline-flex w-fit rounded-lg p-0.5"
              >
                {(["summary", "rubric"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => setTab(t)}
                    className={cn(
                      "rounded-md px-3 py-1 text-sm capitalize",
                      tab === t
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {tab === "summary" ? (
                <div className="grid gap-4">
                  <p className="text-sm leading-relaxed">
                    {data.summary ?? "No summary for this call."}
                  </p>
                  {data.findings.length > 0 && (
                    <div className="grid gap-2">
                      <h3 className="text-sm font-medium">Compliance</h3>
                      <ul className="divide-y rounded-lg border">
                        {data.findings.map((f) => (
                          <li
                            key={f.id}
                            className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                          >
                            <span className="min-w-0 truncate">{f.rule}</span>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                                f.failed
                                  ? "bg-alert-soft text-alert"
                                  : "bg-muted text-muted-foreground",
                              )}
                            >
                              {f.status}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <ul className="grid gap-2">
                  {data.criteria.length === 0 && (
                    <li className="text-muted-foreground text-sm">
                      No rubric results for this call.
                    </li>
                  )}
                  {data.criteria.map((c) => {
                    const share = c.max > 0 ? (100 * c.score) / c.max : null;
                    const t = tierOf(share);
                    return (
                      <li key={c.key} className="bg-muted/40 rounded-lg p-3">
                        <div className="flex items-start justify-between gap-3 text-sm">
                          <span className="min-w-0">
                            {c.label}
                            {c.critical && (
                              <AlertTriangle
                                className="text-alert ml-1 inline size-3.5 align-[-2px]"
                                aria-label="Critical"
                              />
                            )}
                          </span>
                          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                            {c.verdict}
                            {c.max > 0 && ` · ${c.score}/${c.max}`}
                          </span>
                        </div>
                        {share != null && t && (
                          <div className="bg-muted mt-2 h-[5px] overflow-hidden rounded-full">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                TIER_FILL[t],
                              )}
                              style={{ width: `${Math.max(2, share)}%` }}
                            />
                          </div>
                        )}
                        {c.reasoning && (
                          <p className="text-muted-foreground mt-2 text-xs leading-relaxed">
                            {c.reasoning}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t px-5 py-3">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button size="sm" asChild>
            <Link href={`/app/${orgSlug}/calls/${callId}`}>
              Open full audit <ArrowRight />
            </Link>
          </Button>
        </footer>
      </div>
    </div>
  );
}

/** A score ring drawn with a conic gradient in the tier's colour. */
function ScoreRing({ score }: { score: number | null }) {
  const t = tierOf(score);
  const colour =
    t === "excellent"
      ? "var(--pass)"
      : t === "review"
        ? "var(--review)"
        : t === "poor"
          ? "var(--alert)"
          : "var(--series)";
  const deg = score == null ? 0 : Math.max(0, Math.min(100, score)) * 3.6;
  return (
    <div
      className="grid size-[5.5rem] shrink-0 place-items-center rounded-full"
      style={{
        background: `conic-gradient(${colour} ${deg}deg, var(--muted) ${deg}deg)`,
      }}
      aria-label={score == null ? "No score" : `Score ${Math.round(score)}%`}
    >
      <div className="bg-card grid size-[4.5rem] place-items-center rounded-full">
        <span className="font-serif text-2xl tracking-[-0.03em] tabular-nums">
          {score == null ? "—" : `${Math.round(score)}%`}
        </span>
      </div>
    </div>
  );
}

/** Loads a short-lived audio link only when asked, with a way to renew it once it expires. */
function AudioBar({ callId }: { callId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const load = () =>
    start(async () => {
      setError(null);
      const res = await getCallAudioUrl(callId);
      if (res.ok) setUrl(res.url);
      else setError(res.message);
    });

  return (
    <div className="bg-muted/40 grid gap-2 rounded-lg border p-3">
      {url ? (
        <audio
          controls
          src={url}
          className="h-9 w-full"
          onError={() => {
            setUrl(null);
            setError("The audio link expired.");
          }}
        />
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground flex items-center gap-2 text-sm">
            <Volume2 className="size-4" />
            {error ?? "Recording"}
          </span>
          <Button size="sm" variant="outline" onClick={load} disabled={pending}>
            {pending ? (
              <Loader2 className="animate-spin" />
            ) : error ? (
              <RefreshCw />
            ) : null}
            {error ? "Refresh link" : "Load audio"}
          </Button>
        </div>
      )}
    </div>
  );
}
