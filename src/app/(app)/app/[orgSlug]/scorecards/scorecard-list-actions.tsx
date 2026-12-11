"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MoreHorizontal, Plus } from "lucide-react";
import {
  createScorecard,
  setDefaultScorecard,
  setScorecardArchived,
} from "@/app/(app)/scorecards-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type TemplateOption = {
  id: string;
  name: string;
  description: string;
  criteria: number;
};

/** Start a scorecard from a template or from scratch, then open it in the editor. */
export function NewScorecardDialog({
  orgId,
  orgSlug,
  templates,
  variant = "default",
}: {
  orgId: string;
  orgSlug: string;
  templates: TemplateOption[];
  variant?: "outline" | "default";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(templates[0]?.id ?? "blank");
  const [pending, start] = useTransition();
  const options = [
    ...templates,
    {
      id: "blank",
      name: "Start blank",
      description: "One empty section to fill in with your own criteria.",
      criteria: 1,
    },
  ];

  function create() {
    start(async () => {
      const res = await createScorecard(orgId, choice);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setOpen(false);
      router.push(`/app/${orgSlug}/scorecards/${res.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant}>
          <Plus aria-hidden /> New scorecard
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New scorecard</DialogTitle>
          <DialogDescription>
            Start from a template and adapt it, or start blank. Nothing is used
            for scoring until you review it.
          </DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2">
          <legend className="sr-only">Start from</legend>
          {options.map((o) => (
            <label
              key={o.id}
              className="has-[:checked]:border-foreground/40 has-[:checked]:bg-muted/60 hover:bg-muted/40 flex cursor-pointer gap-3 rounded-md border p-3 transition-colors"
            >
              <input
                type="radio"
                name="template"
                value={o.id}
                checked={choice === o.id}
                onChange={() => setChoice(o.id)}
                className="accent-foreground mt-0.5"
              />
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">
                  {o.name}
                  {o.id !== "blank" && (
                    <span className="text-muted-foreground font-normal">
                      {" "}
                      · {o.criteria} criteria
                    </span>
                  )}
                </span>
                <span className="text-muted-foreground text-xs">
                  {o.description}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={create} disabled={pending}>
            {pending ? "Creating…" : "Create and edit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Make default, archive or restore one scorecard. */
export function ScorecardMenu({
  orgId,
  id,
  name,
  isDefault,
  archived,
}: {
  orgId: string;
  id: string;
  name: string;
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

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={pending}
          aria-label={`Actions for ${name}`}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {archived ? (
          <DropdownMenuItem
            onSelect={() => run(() => setScorecardArchived(orgId, id, false))}
          >
            Restore
          </DropdownMenuItem>
        ) : (
          <>
            {!isDefault && (
              <DropdownMenuItem
                onSelect={() => run(() => setDefaultScorecard(orgId, id))}
              >
                Make default
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onSelect={() => {
                if (
                  isDefault &&
                  !confirm(
                    "This is the default scorecard. Calls no other scorecard covers can't be audited until you choose another default. Archive it?",
                  )
                )
                  return;
                run(() => setScorecardArchived(orgId, id, true));
              }}
            >
              Archive
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
