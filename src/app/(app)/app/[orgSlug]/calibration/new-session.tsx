"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createCalibrationSession } from "@/app/(app)/calibration-actions";
import {
  MAX_CALIBRATION_CALLS,
  MAX_CALIBRATION_PEOPLE,
} from "@/lib/reviews/calibration";

export type PickableCall = {
  id: string;
  name: string;
  agent: string | null;
  when: string;
};

export function NewSession({
  orgId,
  orgSlug,
  calls,
  reviewers,
  meId,
}: {
  orgId: string;
  orgSlug: string;
  calls: PickableCall[];
  reviewers: { id: string; name: string }[];
  meId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [due, setDue] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [people, setPeople] = useState<Set<string>>(new Set([meId]));
  const [pending, start] = useTransition();

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t
      ? calls.filter(
          (c) =>
            c.name.toLowerCase().includes(t) ||
            c.agent?.toLowerCase().includes(t),
        )
      : calls;
  }, [calls, q]);

  const toggle = (set: Set<string>, id: string, max: number) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else if (next.size < max) next.add(id);
    else toast.error(`At most ${max}.`);
    return next;
  };

  if (!open)
    return (
      <Button onClick={() => setOpen(true)}>
        <Plus /> New session
      </Button>
    );

  return (
    <form
      className="bg-card grid gap-5 rounded-xl border p-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await createCalibrationSession(orgId, {
            name,
            notes: notes.trim() || null,
            dueAt: due || null,
            callIds: [...picked],
            participantIds: [...people],
          });
          if (!res.ok) {
            toast.error(res.message);
            return;
          }
          toast.success(res.message);
          router.push(`/app/${orgSlug}/calibration/${res.sessionId}`);
        });
      }}
    >
      <h2 className="font-medium">New calibration session</h2>
      <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
        <div className="grid gap-2">
          <Label htmlFor="cal-name">Name</Label>
          <Input
            id="cal-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="e.g. December week 2"
            required
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cal-due">Score by (optional)</Label>
          <Input
            id="cal-due"
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="cal-notes">Notes for reviewers (optional)</Label>
        <Textarea
          id="cal-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={1000}
          rows={2}
        />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">
          Reviewers{" "}
          <span className="text-muted-foreground font-normal">
            ({people.size} picked, at least 2)
          </span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {reviewers.map((r) => (
            <label
              key={r.id}
              className="has-checked:border-foreground has-checked:bg-foreground/5 flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm"
            >
              <input
                type="checkbox"
                checked={people.has(r.id)}
                onChange={() =>
                  setPeople((s) => toggle(s, r.id, MAX_CALIBRATION_PEOPLE))
                }
              />
              {r.name}
              {r.id === meId && (
                <span className="text-muted-foreground text-xs">(you)</span>
              )}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">
          Calls{" "}
          <span className="text-muted-foreground font-normal">
            ({picked.size} picked, up to {MAX_CALIBRATION_CALLS})
          </span>
        </legend>
        {calls.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No scored calls yet. Calibration needs calls that have been graded.
          </p>
        ) : (
          <>
            <Input
              aria-label="Search calls"
              placeholder="Search by file or agent"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="max-w-sm"
            />
            <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
              {shown.map((c) => (
                <li key={c.id}>
                  <label className="hover:bg-muted/50 flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={picked.has(c.id)}
                      onChange={() =>
                        setPicked((s) => toggle(s, c.id, MAX_CALIBRATION_CALLS))
                      }
                    />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {c.agent ?? "No agent"} · {c.when}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
      </fieldset>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button
          disabled={
            pending || !name.trim() || picked.size === 0 || people.size < 2
          }
        >
          {pending ? "Creating…" : "Create session"}
        </Button>
      </div>
    </form>
  );
}
