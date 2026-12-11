"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MoreHorizontal, Search } from "lucide-react";
import {
  deleteDepartment,
  deleteTeam,
  saveDepartment,
  saveTeam,
  setAgentTeam,
  setTeamAgents,
} from "@/app/(app)/teams-actions";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/*
 * Each dialog's form lives inside the dialog's content, which unmounts when the dialog closes,
 * so every opening starts from the saved values (also when a menu opens the dialog).
 */

type Option = { id: string; name: string };
export type TeamDraft = {
  id: string;
  name: string;
  departmentId: string | null;
  leaderName: string | null;
};
export type AgentOption = {
  id: string;
  name: string;
  teamId: string | null;
  teamName: string | null;
};

const selectClass =
  "border-input bg-card focus-visible:border-ring focus-visible:ring-ring/40 h-9 w-full rounded-md border px-2 text-sm outline-none focus-visible:ring-[3px]";

function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="text-destructive text-sm" role="alert">
      {message}
    </p>
  );
}

/** The dialog's own open state when it has a trigger, else the caller's (a menu). */
function useOpen(open?: boolean, onOpenChange?: (open: boolean) => void) {
  const [own, setOwn] = useState(false);
  return [open ?? own, onOpenChange ?? setOwn] as const;
}

/** Create a department, or rename one when `department` is given. */
export function DepartmentDialog({
  orgId,
  department,
  trigger,
  open,
  onOpenChange,
}: {
  orgId: string;
  department?: Option;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [isOpen, setOpen] = useOpen(open, onOpenChange);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-md">
        <DepartmentForm
          orgId={orgId}
          department={department}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function DepartmentForm({
  orgId,
  department,
  onDone,
}: {
  orgId: string;
  department?: Option;
  onDone: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(department?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await saveDepartment(orgId, department?.id ?? null, name);
      if (!res.ok) return setError(res.message);
      toast.success(res.message ?? "Saved.");
      onDone();
      router.refresh();
    });
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>
          {department ? "Rename department" : "New department"}
        </DialogTitle>
        <DialogDescription>
          For example Customer care, Collections or Sales. A scorecard can be
          limited to one or more departments.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="department-name">Name</Label>
        <Input
          id="department-name"
          value={name}
          maxLength={80}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
        <ErrorLine message={error} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !name.trim()}>
          {pending ? "Saving…" : department ? "Save" : "Add department"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Create a team, or edit one when `team` is given. */
export function TeamDialog({
  orgId,
  team,
  departments,
  defaultDepartmentId = null,
  trigger,
  open,
  onOpenChange,
}: {
  orgId: string;
  team?: TeamDraft;
  departments: Option[];
  defaultDepartmentId?: string | null;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [isOpen, setOpen] = useOpen(open, onOpenChange);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-md">
        <TeamForm
          orgId={orgId}
          team={team}
          departments={departments}
          defaultDepartmentId={defaultDepartmentId}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function TeamForm({
  orgId,
  team,
  departments,
  defaultDepartmentId,
  onDone,
}: {
  orgId: string;
  team?: TeamDraft;
  departments: Option[];
  defaultDepartmentId: string | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState({
    name: team?.name ?? "",
    departmentId: team ? team.departmentId : defaultDepartmentId,
    leaderName: team?.leaderName ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await saveTeam(orgId, team?.id ?? null, draft);
      if (!res.ok) return setError(res.message);
      toast.success(res.message ?? "Saved.");
      onDone();
      router.refresh();
    });
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{team ? "Edit team" : "New team"}</DialogTitle>
        <DialogDescription>
          Agents belong to one team. Reports, rankings and the calls list can be
          filtered by team and department.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="team-name">Name</Label>
        <Input
          id="team-name"
          value={draft.name}
          maxLength={80}
          autoFocus
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="team-department">Department</Label>
        <select
          id="team-department"
          className={selectClass}
          value={draft.departmentId ?? ""}
          onChange={(e) =>
            setDraft({ ...draft, departmentId: e.target.value || null })
          }
        >
          <option value="">No department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="team-leader">Team leader (optional)</Label>
        <Input
          id="team-leader"
          value={draft.leaderName}
          maxLength={120}
          placeholder="Shown on agent profiles and reports"
          onChange={(e) => setDraft({ ...draft, leaderName: e.target.value })}
        />
      </div>
      <ErrorLine message={error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !draft.name.trim()}>
          {pending ? "Saving…" : team ? "Save" : "Add team"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Tick the agents who are in a team. Ticking someone from another team moves them. */
export function TeamAgentsDialog({
  orgId,
  team,
  agents,
  open,
  onOpenChange,
}: {
  orgId: string;
  team: Option;
  agents: AgentOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <TeamAgentsForm
          orgId={orgId}
          team={team}
          agents={agents}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function TeamAgentsForm({
  orgId,
  team,
  agents,
  onDone,
}: {
  orgId: string;
  team: Option;
  agents: AgentOption[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(agents.filter((a) => a.teamId === team.id).map((a) => a.id)),
  );
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? agents.filter((a) => a.name.toLowerCase().includes(q)) : agents;
  }, [agents, query]);
  const moving = agents.filter(
    (a) => picked.has(a.id) && a.teamId && a.teamId !== team.id,
  ).length;

  function toggle(id: string) {
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save() {
    setError(null);
    start(async () => {
      const res = await setTeamAgents(orgId, team.id, [...picked]);
      if (!res.ok) return setError(res.message);
      toast.success(res.message ?? "Saved.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Agents in {team.name}</DialogTitle>
        <DialogDescription>
          An agent is in one team at a time. Their past calls count toward the
          team they are in now.
        </DialogDescription>
      </DialogHeader>
      {agents.length > 8 && (
        <div className="relative">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            aria-label="Find an agent"
            placeholder="Find an agent"
            className="pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      <fieldset className="grid max-h-80 gap-0.5 overflow-y-auto rounded-md border p-1">
        <legend className="sr-only">Agents</legend>
        {shown.length === 0 && (
          <p className="text-muted-foreground px-2 py-3 text-sm">
            {agents.length === 0 ? "No agents yet." : "No agent matches."}
          </p>
        )}
        {shown.map((a) => (
          <label
            key={a.id}
            className="hover:bg-muted/60 flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 text-sm"
          >
            <input
              type="checkbox"
              className="accent-foreground size-4"
              checked={picked.has(a.id)}
              onChange={() => toggle(a.id)}
            />
            <span className="min-w-0 flex-1 truncate">{a.name}</span>
            {a.teamId && a.teamId !== team.id && (
              <span className="text-muted-foreground shrink-0 text-xs">
                in {a.teamName}
              </span>
            )}
          </label>
        ))}
      </fieldset>
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {picked.size} selected
        {moving > 0 &&
          ` · ${moving} will move from ${moving === 1 ? "another team" : "other teams"}`}
      </p>
      <ErrorLine message={error} />
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={save} disabled={pending}>
          {pending ? "Saving…" : "Save agents"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Asks before deleting; the action runs only on confirmation. */
function ConfirmDialog({
  title,
  description,
  confirmLabel,
  open,
  onOpenChange,
  onConfirm,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<{ ok: boolean; message?: string }>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <ConfirmBody
          title={title}
          description={description}
          confirmLabel={confirmLabel}
          onConfirm={onConfirm}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ConfirmBody({
  title,
  description,
  confirmLabel,
  onConfirm,
  onDone,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<{ ok: boolean; message?: string }>;
  onDone: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <ErrorLine message={error} />
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          variant="destructive"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await onConfirm();
              if (!res.ok) return setError(res.message ?? "Try again.");
              toast.success(res.message ?? "Deleted.");
              onDone();
              router.refresh();
            })
          }
        >
          {pending ? "Deleting…" : confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Rename or delete a department. */
export function DepartmentMenu({
  orgId,
  department,
  teamCount,
}: {
  orgId: string;
  department: Option;
  teamCount: number;
}) {
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${department.name}`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog("rename")}>
            Rename
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setDialog("delete")}
          >
            Delete department
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DepartmentDialog
        orgId={orgId}
        department={department}
        open={dialog === "rename"}
        onOpenChange={(o) => setDialog(o ? "rename" : null)}
      />
      <ConfirmDialog
        title={`Delete ${department.name}?`}
        description={
          teamCount
            ? `${teamCount === 1 ? "Its team stays" : `Its ${teamCount} teams stay`}, without a department. Agents, calls and scores are kept.`
            : "Agents, calls and scores are kept."
        }
        confirmLabel="Delete department"
        open={dialog === "delete"}
        onOpenChange={(o) => setDialog(o ? "delete" : null)}
        onConfirm={() => deleteDepartment(orgId, department.id)}
      />
    </>
  );
}

/** Edit a team, choose its agents, or delete it. */
export function TeamMenu({
  orgId,
  team,
  departments,
  agents,
}: {
  orgId: string;
  team: TeamDraft;
  departments: Option[];
  agents: AgentOption[];
}) {
  const [dialog, setDialog] = useState<"edit" | "agents" | "delete" | null>(
    null,
  );
  const size = agents.filter((a) => a.teamId === team.id).length;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${team.name}`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog("agents")}>
            Choose agents
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("edit")}>
            Edit team
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setDialog("delete")}
          >
            Delete team
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <TeamDialog
        orgId={orgId}
        team={team}
        departments={departments}
        open={dialog === "edit"}
        onOpenChange={(o) => setDialog(o ? "edit" : null)}
      />
      <TeamAgentsDialog
        orgId={orgId}
        team={{ id: team.id, name: team.name }}
        agents={agents}
        open={dialog === "agents"}
        onOpenChange={(o) => setDialog(o ? "agents" : null)}
      />
      <ConfirmDialog
        title={`Delete ${team.name}?`}
        description={
          size
            ? `${size === 1 ? "Its agent stays" : `Its ${size} agents stay`}, without a team. Calls and scores are kept.`
            : "Calls and scores are kept."
        }
        confirmLabel="Delete team"
        open={dialog === "delete"}
        onOpenChange={(o) => setDialog(o ? "delete" : null)}
        onConfirm={() => deleteTeam(orgId, team.id)}
      />
    </>
  );
}

/** Opens the agent picker for a team straight from its agent count. */
export function TeamAgentsButton({
  orgId,
  team,
  agents,
  children,
}: {
  orgId: string;
  team: Option;
  agents: AgentOption[];
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="underline-offset-4 hover:underline"
        aria-label={`Choose the agents in ${team.name}`}
      >
        {children}
      </button>
      <TeamAgentsDialog
        orgId={orgId}
        team={team}
        agents={agents}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

/** Puts an agent who has no team into one. */
export function AgentTeamSelect({
  orgId,
  agent,
  teams,
}: {
  orgId: string;
  agent: Option;
  teams: Option[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={`Team for ${agent.name}`}
      className={cn(selectClass, "h-8 w-44 shrink-0")}
      defaultValue=""
      disabled={pending || teams.length === 0}
      onChange={(e) => {
        const teamId = e.target.value;
        if (!teamId) return;
        start(async () => {
          const res = await setAgentTeam(orgId, agent.id, teamId);
          if (!res.ok) toast.error(res.message);
          else toast.success(res.message ?? "Saved.");
          router.refresh();
        });
      }}
    >
      <option value="">{teams.length ? "Add to team…" : "No teams yet"}</option>
      {teams.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );
}
