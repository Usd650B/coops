"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SlidersHorizontal } from "lucide-react";
import { saveRankingSettings } from "@/app/(app)/performance-actions";
import {
  COMPONENT_LABELS,
  DEFAULT_RANKING,
  MAX_CUSTOMER_WEIGHT,
  MIN_QA_WEIGHT,
  RANKING_COMPONENTS,
  rankingSettingsSchema,
  type RankingComponent,
  type RankingSettings,
} from "@/lib/performance/ranking";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Owners and admins change the ranking weights and the minimum number of calls here. */
export function RankingSettingsButton({
  orgId,
  settings,
}: {
  orgId: string;
  settings: RankingSettings;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <SlidersHorizontal /> Adjust weights
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <SettingsForm
          orgId={orgId}
          settings={settings}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

type Draft = Record<RankingComponent | "minCalls", string>;

const toDraft = (s: RankingSettings): Draft => ({
  qa: String(s.weights.qa),
  compliance: String(s.weights.compliance),
  resolution: String(s.weights.resolution),
  communication: String(s.weights.communication),
  customer: String(s.weights.customer),
  minCalls: String(s.minCalls),
});

const toNumber = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));

function SettingsForm({
  orgId,
  settings,
  onDone,
}: {
  orgId: string;
  settings: RankingSettings;
  onDone: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft>(() => toDraft(settings));
  const [error, setError] = useState<string | null>(null);

  const candidate = {
    weights: Object.fromEntries(
      RANKING_COMPONENTS.map((c) => [c, toNumber(draft[c])]),
    ) as Record<RankingComponent, number>,
    minCalls: toNumber(draft.minCalls),
  };
  const total = RANKING_COMPONENTS.reduce(
    (a, c) =>
      a + (Number.isFinite(candidate.weights[c]) ? candidate.weights[c] : 0),
    0,
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = rankingSettingsSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the weights.");
      return;
    }
    setError(null);
    start(async () => {
      const res = await saveRankingSettings(orgId, parsed.data);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      toast.success(res.message);
      onDone();
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>Ranking weights</DialogTitle>
        <DialogDescription>
          How much each part counts toward an agent&apos;s performance score.
          The weights add up to 100%. The QA score counts at least{" "}
          {MIN_QA_WEIGHT}% and customer experience at most {MAX_CUSTOMER_WEIGHT}
          %, so customer mood never decides a rank on its own. Every change is
          recorded in the audit log.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2.5">
        {RANKING_COMPONENTS.map((c) => (
          <div key={c} className="flex items-center justify-between gap-4">
            <Label htmlFor={`weight-${c}`} className="font-normal">
              {COMPONENT_LABELS[c]}
            </Label>
            <div className="flex items-center gap-1.5">
              <Input
                id={`weight-${c}`}
                inputMode="numeric"
                value={draft[c]}
                onChange={(e) => setDraft({ ...draft, [c]: e.target.value })}
                className="h-8 w-16 text-right tabular-nums"
                aria-describedby="weights-total"
              />
              <span className="text-muted-foreground w-3 text-sm">%</span>
            </div>
          </div>
        ))}
        <p
          id="weights-total"
          className={cn(
            "flex items-center justify-between border-t pt-2.5 text-sm",
            total === 100 ? "text-muted-foreground" : "text-alert font-medium",
          )}
        >
          <span>Total</span>
          <span className="pr-[1.125rem] tabular-nums">{total}%</span>
        </p>
      </div>
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="min-calls" className="grid gap-0.5 font-normal">
          Audited calls needed to be ranked
          <span className="text-muted-foreground text-xs">
            Agents with fewer show as Insufficient data.
          </span>
        </Label>
        <Input
          id="min-calls"
          inputMode="numeric"
          value={draft.minCalls}
          onChange={(e) => setDraft({ ...draft, minCalls: e.target.value })}
          className="h-8 w-16 text-right tabular-nums"
        />
      </div>
      {error && (
        <p role="alert" className="text-alert text-sm">
          {error}
        </p>
      )}
      <DialogFooter className="sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setDraft(toDraft(DEFAULT_RANKING));
            setError(null);
          }}
          disabled={pending}
        >
          Use the defaults
        </Button>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onDone}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
