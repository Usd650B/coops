"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import {
  acknowledgeCoachingSession,
  addCoachingAction,
  addCoachingNote,
  addFocusArea,
  cancelCoachingSession,
  closeFocusArea,
  completeCoachingSession,
  createCoachingSession,
  deleteCoachingNote,
  updateCoachingAction,
} from "@/app/(app)/coaching-actions";
import { MAX_SESSION_CALLS } from "@/lib/coaching/coaching";

type Res = { ok: boolean; message?: string };

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, after?: (r: Res) => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        if (res.message) toast.success(res.message);
      } else toast.error(res.message ?? "Something went wrong.");
      after?.(res);
      router.refresh();
    });
  return { pending, run };
}

export function NoteForm({
  agentId,
  callId,
  sessionId,
  compact = false,
}: {
  agentId: string;
  callId?: string;
  sessionId?: string;
  compact?: boolean;
}) {
  const { pending, run } = useAction();
  const [body, setBody] = useState("");
  const [shared, setShared] = useState(true);
  const id = `note-${callId ?? sessionId ?? agentId}`;
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => addCoachingNote(agentId, { body, shared, callId, sessionId }),
          (r) => r.ok && setBody(""),
        );
      }}
    >
      <Label htmlFor={id} className={compact ? "sr-only" : undefined}>
        Coaching note
      </Label>
      <Textarea
        id={id}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={2000}
        rows={compact ? 2 : 3}
        placeholder="What went well, what to try next time…"
        required
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-muted-foreground flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={shared}
            onChange={(e) => setShared(e.target.checked)}
            className="accent-foreground size-3.5"
          />
          Agent can read this
        </label>
        <Button type="submit" size="sm" disabled={pending || !body.trim()}>
          {pending ? "Saving…" : "Add note"}
        </Button>
      </div>
    </form>
  );
}

export function DeleteNoteButton({ noteId }: { noteId: string }) {
  const { pending, run } = useAction();
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="text-muted-foreground size-7"
      disabled={pending}
      aria-label="Delete note"
      onClick={() => {
        if (confirm("Delete this note? This can't be undone."))
          run(() => deleteCoachingNote(noteId));
      }}
    >
      <Trash2 className="size-3.5" />
    </Button>
  );
}

export function FocusForm({
  agentId,
  options,
}: {
  agentId: string;
  /** Criteria to pick from, weakest first, with the agent's current rate. */
  options: {
    key: string;
    label: string;
    rate: number | null;
    suggested: boolean;
  }[];
}) {
  const { pending, run } = useAction();
  const first = options[0];
  const [key, setKey] = useState(first?.key ?? "");
  const [label, setLabel] = useState(first?.label ?? "");
  const [target, setTarget] = useState("80");
  if (!options.length)
    return (
      <p className="text-muted-foreground text-sm">
        Focus areas come from scorecard criteria. Once this agent has scored
        calls, pick one to work on.
      </p>
    );
  const t = Number(target);
  return (
    <form
      className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        run(() =>
          addFocusArea(agentId, { criterionKey: key, label, targetPct: t }),
        );
      }}
    >
      <NativeSelect
        name="criterion"
        id={`focus-criterion-${agentId}`}
        label="Criterion"
        value={key}
        onChange={(e) => {
          setKey(e.target.value);
          setLabel(options.find((o) => o.key === e.target.value)?.label ?? "");
        }}
      >
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
            {o.rate != null ? ` (${Math.round(o.rate)}% met)` : ""}
            {o.suggested ? " · suggested" : ""}
          </option>
        ))}
      </NativeSelect>
      <div className="grid gap-2">
        <Label htmlFor={`focus-label-${agentId}`}>
          Goal, in the agent&apos;s words
        </Label>
        <Input
          id={`focus-label-${agentId}`}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={120}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`focus-target-${agentId}`}>Target %</Label>
        <Input
          id={`focus-target-${agentId}`}
          type="number"
          min={1}
          max={100}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          required
        />
      </div>
      <Button
        type="submit"
        disabled={pending || !label.trim() || !(t >= 1 && t <= 100)}
      >
        {pending ? "Adding…" : "Add focus"}
      </Button>
    </form>
  );
}

export function CloseFocusButtons({ focusId }: { focusId: string }) {
  const { pending, run } = useAction();
  return (
    <div className="flex gap-1">
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => run(() => closeFocusArea(focusId, "achieved"))}
      >
        <Check /> Achieved
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => {
          if (confirm("Stop working on this focus area?"))
            run(() => closeFocusArea(focusId, "dropped"));
        }}
      >
        <X /> Drop
      </Button>
    </div>
  );
}

export function PlanSessionForm({
  agentId,
  focus,
  calls,
  sessionHref,
}: {
  agentId: string;
  focus: { key: string; label: string }[];
  calls: { id: string; label: string; detail: string }[];
  /** Where to go once planned; `{id}` is replaced with the new session id. */
  sessionHref: string;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [date, setDate] = useState("");
  const [agenda, setAgenda] = useState("");
  const [keys, setKeys] = useState<string[]>(focus.map((f) => f.key));
  const [callIds, setCallIds] = useState<string[]>([]);
  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            createCoachingSession(agentId, {
              scheduledFor: date || null,
              agenda: agenda || null,
              focusKeys: keys,
              callIds,
            }),
          (r) => {
            const id = (r as Res & { sessionId?: string }).sessionId;
            if (r.ok && id) router.push(sessionHref.replace("{id}", id));
          },
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <div className="grid content-start gap-2">
          <Label htmlFor={`session-date-${agentId}`}>Date</Label>
          <Input
            id={`session-date-${agentId}`}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`session-agenda-${agentId}`}>
            What you&apos;ll cover
          </Label>
          <Textarea
            id={`session-agenda-${agentId}`}
            value={agenda}
            onChange={(e) => setAgenda(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="The agent will see this before the session."
          />
        </div>
      </div>
      {focus.length > 0 && (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-sm font-medium">Focus areas</legend>
          {focus.map((f) => (
            <label key={f.key} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={keys.includes(f.key)}
                onChange={() => setKeys((k) => toggle(k, f.key))}
                className="accent-foreground size-4"
              />
              {f.label}
            </label>
          ))}
        </fieldset>
      )}
      {calls.length > 0 && (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-sm font-medium">
            Calls to listen to together{" "}
            <span className="text-muted-foreground font-normal">
              ({callIds.length}/{MAX_SESSION_CALLS})
            </span>
          </legend>
          {calls.map((c) => (
            <label key={c.id} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={callIds.includes(c.id)}
                disabled={
                  !callIds.includes(c.id) && callIds.length >= MAX_SESSION_CALLS
                }
                onChange={() => setCallIds((k) => toggle(k, c.id))}
                className="accent-foreground mt-0.5 size-4"
              />
              <span className="min-w-0">
                <span className="block truncate">{c.label}</span>
                <span className="text-muted-foreground text-xs">
                  {c.detail}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Planning…" : "Plan session"}
        </Button>
      </div>
    </form>
  );
}

export function CompleteSessionForm({ sessionId }: { sessionId: string }) {
  const { pending, run } = useAction();
  const [outcome, setOutcome] = useState("");
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => completeCoachingSession(sessionId, { outcome }));
      }}
    >
      <Label htmlFor={`outcome-${sessionId}`}>What you agreed</Label>
      <Textarea
        id={`outcome-${sessionId}`}
        value={outcome}
        onChange={(e) => setOutcome(e.target.value)}
        maxLength={2000}
        rows={4}
        placeholder="Next steps the agent will work on. The agent can read this."
        required
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !outcome.trim()}>
          {pending ? "Saving…" : "Complete session"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            if (confirm("Cancel this session?"))
              run(() => cancelCoachingSession(sessionId));
          }}
        >
          Cancel session
        </Button>
      </div>
    </form>
  );
}

export function AcknowledgeSessionButton({ sessionId }: { sessionId: string }) {
  const { pending, run } = useAction();
  return (
    <Button
      disabled={pending}
      onClick={() => run(() => acknowledgeCoachingSession(sessionId))}
    >
      <Check /> I&apos;ve read this
    </Button>
  );
}

/** Assign an improvement action: what to do, the area it works on, and when it is due. */
export function ActionForm({
  agentId,
  sessionId,
  areas,
  defaultDue,
}: {
  agentId: string;
  sessionId?: string;
  /** Criteria the action can work on, the session's focus first. */
  areas: { key: string; label: string }[];
  /** YYYY-MM-DD, worked out on the server in the organization's time zone. */
  defaultDue: string;
}) {
  const { pending, run } = useAction();
  const [title, setTitle] = useState("");
  const [area, setArea] = useState(areas[0]?.key ?? "");
  const [due, setDue] = useState(defaultDue);
  const id = `action-${sessionId ?? agentId}`;
  return (
    <form
      className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_10rem_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            addCoachingAction(agentId, {
              title,
              dueOn: due || null,
              criterionKey: area || null,
              sessionId: sessionId ?? null,
            }),
          (r) => {
            if (r.ok) setTitle("");
          },
        );
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor={`${id}-title`}>Action</Label>
        <Input
          id={`${id}-title`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          placeholder="Confirm the customer's account number before any change"
          required
        />
      </div>
      <NativeSelect
        id={`${id}-area`}
        name="area"
        label="Area"
        value={area}
        onChange={(e) => setArea(e.target.value)}
      >
        <option value="">General</option>
        {areas.map((a) => (
          <option key={a.key} value={a.key}>
            {a.label}
          </option>
        ))}
      </NativeSelect>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-due`}>Due</Label>
        <Input
          id={`${id}-due`}
          type="date"
          value={due}
          onChange={(e) => setDue(e.target.value)}
        />
      </div>
      <Button type="submit" disabled={pending || title.trim().length < 2}>
        {pending ? "Assigning…" : "Assign action"}
      </Button>
    </form>
  );
}

/** Mark an open action done, with feedback, or cancel it; reopen a closed one. */
export function ActionControls({
  actionId,
  status,
}: {
  actionId: string;
  status: "open" | "done" | "cancelled";
}) {
  const { pending, run } = useAction();
  const [finishing, setFinishing] = useState(false);
  const [feedback, setFeedback] = useState("");
  if (status !== "open")
    return (
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() =>
          run(() => updateCoachingAction(actionId, { status: "open" }))
        }
      >
        Reopen
      </Button>
    );
  if (finishing)
    return (
      <form
        className="grid w-full gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => updateCoachingAction(actionId, { status: "done", feedback }),
            (r) => {
              if (r.ok) setFinishing(false);
            },
          );
        }}
      >
        <Label htmlFor={`feedback-${actionId}`}>Feedback (optional)</Label>
        <Textarea
          id={`feedback-${actionId}`}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          maxLength={2000}
          rows={2}
          placeholder="How it went. The agent can read this."
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={pending}>
            <Check /> {pending ? "Saving…" : "Save as done"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => setFinishing(false)}
          >
            Back
          </Button>
        </div>
      </form>
    );
  return (
    <div className="flex gap-1">
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => setFinishing(true)}
      >
        <Check /> Mark done
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => {
          if (confirm("Cancel this action?"))
            run(() => updateCoachingAction(actionId, { status: "cancelled" }));
        }}
      >
        <X /> Cancel
      </Button>
    </div>
  );
}
