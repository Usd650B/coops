"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { saveAgent, setAgentArchived } from "@/app/(app)/agents-actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import type { AgentRow as Agent } from "@/lib/supabase/database.types";

type Person = { id: string; label: string; role: string };

const SOURCE_LABEL: Record<Agent["source"], string | null> = {
  manual: null,
  spreadsheet: "from spreadsheet",
  amazon_connect: "from Amazon Connect",
  genesys_cloud: "from Genesys Cloud",
};

export function AgentForm({
  orgId,
  people,
  agent,
  onDone,
}: {
  orgId: string;
  people: Person[];
  agent?: Agent;
  onDone?: () => void;
}) {
  const [state, action] = useActionState(saveAgent, undefined);
  const [formKey, setFormKey] = useState(0);
  const router = useRouter();
  useEffect(() => {
    if (!state?.ok) return;
    toast.success(state.message);
    router.refresh();
    if (agent) onDone?.();
    else setFormKey((k) => k + 1); // clear the add form
  }, [state, agent, onDone, router]);

  const id = (n: string) => (agent ? `${n}-${agent.id}` : n);
  return (
    <form
      key={formKey}
      action={action}
      className="grid gap-4 sm:grid-cols-2"
      noValidate
    >
      <input type="hidden" name="orgId" value={orgId} />
      {agent && <input type="hidden" name="agentId" value={agent.id} />}
      {!state?.ok && <FormMessage message={state?.message} />}
      <Field
        id={id("displayName")}
        name="displayName"
        label="Name"
        defaultValue={agent?.display_name}
        error={state?.errors?.displayName}
        required
      />
      <Field
        id={id("externalId")}
        name="externalId"
        label="Agent ID"
        placeholder="AG102 (optional)"
        defaultValue={agent?.external_id ?? ""}
        error={state?.errors?.externalId}
        hint="As it appears in file names"
      />
      <Field
        id={id("filenamePattern")}
        name="filenamePattern"
        label="File name pattern"
        placeholder="neema or *_q7_* (optional)"
        defaultValue={agent?.filename_pattern ?? ""}
        error={state?.errors?.filenamePattern}
        hint="Overrides the ID"
      />
      <NativeSelect
        id={id("userId")}
        name="userId"
        label="Coops login"
        defaultValue={agent?.user_id ?? ""}
        error={state?.errors?.userId}
      >
        <option value="">Not linked</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </NativeSelect>
      <div className="flex gap-2 sm:col-span-2">
        <SubmitButton className="w-auto">
          {agent ? "Save" : "Add agent"}
        </SubmitButton>
        {agent && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function AgentRow({
  orgId,
  agent,
  people,
}: {
  orgId: string;
  agent: Agent;
  people: Person[];
}) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const linked = people.find((p) => p.id === agent.user_id);

  if (editing) {
    return (
      <li className="p-4">
        <AgentForm
          orgId={orgId}
          people={people}
          agent={agent}
          onDone={() => setEditing(false)}
        />
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
      <div className="grid gap-0.5">
        <span
          className={
            agent.archived
              ? "text-muted-foreground line-through"
              : "font-medium"
          }
        >
          {agent.display_name}
        </span>
        <span className="text-muted-foreground text-xs">
          {[
            agent.external_id && `ID ${agent.external_id}`,
            SOURCE_LABEL[agent.source],
            agent.filename_pattern && `pattern “${agent.filename_pattern}”`,
            linked ? `login ${linked.label}` : "no login",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      <div className="flex gap-1">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setEditing(true)}
          aria-label={`Edit ${agent.display_name}`}
        >
          <Pencil /> Edit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await setAgentArchived(
                orgId,
                agent.id,
                !agent.archived,
              );
              if (res.ok) toast.success(res.message);
              else toast.error(res.message);
              router.refresh();
            })
          }
        >
          {agent.archived ? <ArchiveRestore /> : <Archive />}{" "}
          {agent.archived ? "Restore" : "Archive"}
        </Button>
      </div>
    </li>
  );
}
