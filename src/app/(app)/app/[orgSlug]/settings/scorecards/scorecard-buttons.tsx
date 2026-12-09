"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  createScorecard,
  setDefaultScorecard,
  setScorecardArchived,
} from "@/app/(app)/scorecards-actions";

export function NewScorecard({
  orgId,
  slug,
  templates,
}: {
  orgId: string;
  slug: string;
  templates: { id: string; name: string; description: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);

  function create(templateId: string) {
    setBusy(templateId);
    start(async () => {
      const res = await createScorecard(orgId, templateId);
      if (!res.ok) {
        toast.error(res.message);
        setBusy(null);
        return;
      }
      router.push(`/app/${slug}/settings/scorecards/${res.id}`);
    });
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">New scorecard</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {templates.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={pending}
            onClick={() => create(t.id)}
            className="hover:bg-muted/60 grid gap-1 rounded-lg border p-3 text-left transition-colors disabled:opacity-60"
          >
            <span className="text-sm font-medium">
              {busy === t.id ? "Creating…" : `From template: ${t.name}`}
            </span>
            <span className="text-muted-foreground text-xs">{t.description}</span>
          </button>
        ))}
        <button
          type="button"
          disabled={pending}
          onClick={() => create("blank")}
          className="hover:bg-muted/60 grid content-start gap-1 rounded-lg border border-dashed p-3 text-left transition-colors disabled:opacity-60"
        >
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <Plus className="size-4" />
            {busy === "blank" ? "Creating…" : "Start blank"}
          </span>
          <span className="text-muted-foreground text-xs">
            Write your own sections and criteria.
          </span>
        </button>
      </div>
    </div>
  );
}

export function ScorecardRowActions({
  orgId,
  id,
  isDefault,
  archived,
}: {
  orgId: string;
  id: string;
  isDefault: boolean;
  archived: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function run(fn: () => Promise<{ ok: boolean; message?: string }>) {
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.message ?? "Something went wrong.");
      else if (res.message) toast.success(res.message);
      router.refresh();
    });
  }

  if (archived)
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => run(() => setScorecardArchived(orgId, id, false))}
      >
        Restore
      </Button>
    );
  return (
    <div className="flex gap-2">
      {!isDefault && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => run(() => setDefaultScorecard(orgId, id))}
        >
          Make default
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => {
          if (
            isDefault &&
            !confirm(
              "This is the default scorecard. New calls won't be graded until you choose another default. Archive it?",
            )
          )
            return;
          run(() => setScorecardArchived(orgId, id, true));
        }}
      >
        Archive
      </Button>
    </div>
  );
}
