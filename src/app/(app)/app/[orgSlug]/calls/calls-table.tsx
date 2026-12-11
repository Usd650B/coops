"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ClipboardCheck,
  Download,
  MoreHorizontal,
  RotateCw,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import {
  auditCallNow,
  auditCalls,
  deleteCalls,
  retryCall,
  retryCalls,
  setCallsAgent,
} from "@/app/(app)/calls-actions";
import { CallStatusBadge, callStatusLabel } from "@/components/app/call-status";
import {
  CALL_COMPLIANCE_LABELS,
  CallComplianceBadge,
  type CallCompliance,
} from "@/components/app/compliance-badges";
import { TBody, TD, TH, THead, TR, Table } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import type { CallList, CallSort, SortDir } from "@/lib/calls/list-params";
import type { CallStatus } from "@/lib/supabase/database.types";
import { toCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";

/** One call as the table shows it; dates and lengths are formatted on the server. */
export type CallTableRow = {
  id: string;
  shortId: string;
  /** The phone system's reference, else the uploaded file's name. */
  name: string;
  status: CallStatus;
  date: string;
  /** YYYY-MM-DD HH:mm in the organization's time zone. */
  stamp: string;
  duration: string | null;
  language: string | null;
  agentName: string | null;
  department: string | null;
  scorePct: number | null;
  passed: boolean | null;
  critical: boolean;
  reviewed: boolean;
  compliance: CallCompliance | null;
};

export type CallTablePermissions = {
  /** Start the AI audit of prepared calls. */
  audit: boolean;
  /** Retry failed calls and change agents. */
  upload: boolean;
  remove: boolean;
  export: boolean;
  /** Everyone's calls, not only the person's own: shows the agent and allows selection. */
  viewAll: boolean;
};

type Result = { ok: boolean; message?: string };

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.message ?? "Something went wrong.");
      else {
        toast.success(res.message ?? "Done.");
        after?.();
      }
      router.refresh();
    });
  return { pending, run };
}

function SelectAll({
  checked,
  indeterminate,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label="Select every call on this page"
      className="accent-foreground size-4 align-middle"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

function SortHeader({
  label,
  sortKey,
  sort,
  dir,
  href,
  align,
}: {
  label: string;
  sortKey: CallSort;
  sort: CallSort;
  dir: SortDir;
  href: string;
  align?: "right";
}) {
  const active = sort === sortKey;
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TH
      align={align}
      aria-sort={!active ? "none" : dir === "asc" ? "ascending" : "descending"}
    >
      <Link
        href={href}
        scroll={false}
        className={cn(
          "hover:text-foreground inline-flex items-center gap-1",
          active && "text-foreground",
        )}
      >
        {label}
        <Icon
          className={cn("size-3", !active && "opacity-40")}
          aria-hidden="true"
        />
      </Link>
    </TH>
  );
}

function Score({ row }: { row: CallTableRow }) {
  if (row.scorePct == null)
    return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        className={cn(
          "font-medium tabular-nums",
          row.passed ? "text-pass" : "text-alert",
        )}
        title={row.passed ? "Passed" : "Failed"}
      >
        {Math.round(row.scorePct)}%
      </span>
      {row.critical && (
        <span
          className="bg-alert-soft text-alert rounded px-1.5 py-0.5 text-[11px] font-medium"
          title="A critical criterion or compliance rule failed"
        >
          Critical
        </span>
      )}
      {row.reviewed && (
        <span
          className="text-muted-foreground text-xs"
          title="Checked by a reviewer"
        >
          Reviewed
        </span>
      )}
    </span>
  );
}

function downloadCsv(rows: CallTableRow[]) {
  const header = [
    "Call ID",
    "File or reference",
    "Agent",
    "Department",
    "Date",
    "Duration",
    "Language",
    "QA score (%)",
    "Result",
    "Compliance",
    "Status",
  ];
  const body = rows.map((r) => [
    r.shortId,
    r.name,
    r.agentName,
    r.department,
    r.stamp,
    r.duration,
    r.language,
    r.scorePct == null ? null : Math.round(r.scorePct * 10) / 10,
    r.passed == null
      ? null
      : r.critical
        ? "Critical failure"
        : r.passed
          ? "Passed"
          : "Failed",
    r.compliance ? CALL_COMPLIANCE_LABELS[r.compliance] : null,
    callStatusLabel(r.status),
  ]);
  const blob = new Blob(["﻿", toCsv([header, ...body])], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `coops-calls-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Choose the agent for one call or several. */
function AssignDialog({
  orgId,
  callIds,
  agents,
  open,
  onOpenChange,
  onDone,
}: {
  orgId: string;
  callIds: string[];
  agents: { id: string; name: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <AssignForm
          orgId={orgId}
          callIds={callIds}
          agents={agents}
          onClose={() => onOpenChange(false)}
          onDone={onDone}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Inside the dialog's content, which unmounts on close: each opening starts with no choice. */
function AssignForm({
  orgId,
  callIds,
  agents,
  onClose,
  onDone,
}: {
  orgId: string;
  callIds: string[];
  agents: { id: string; name: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [agentId, setAgentId] = useState("");
  const { pending, run } = useRun();
  const n = callIds.length;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          Change the agent for {n === 1 ? "this call" : `${n} calls`}
        </DialogTitle>
        <DialogDescription>
          Scores move with the call: they count toward the agent you choose from
          now on, in rankings and reports.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="assign-agent">Agent</Label>
        <select
          id="assign-agent"
          className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/40 h-9 w-full rounded-md border px-2 text-sm outline-none focus-visible:ring-[3px]"
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
        >
          <option value="" disabled>
            Choose an agent
          </option>
          <option value="none">No agent</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={pending || !agentId}
          onClick={() =>
            run(
              () =>
                setCallsAgent({
                  orgId,
                  callIds,
                  agentId: agentId === "none" ? null : agentId,
                }),
              () => {
                onClose();
                onDone();
              },
            )
          }
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}

function DeleteDialog({
  orgId,
  callIds,
  open,
  onOpenChange,
  onDone,
}: {
  orgId: string;
  callIds: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const { pending, run } = useRun();
  const n = callIds.length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Delete {n === 1 ? "this call" : `${n} calls`}?
          </DialogTitle>
          <DialogDescription>
            {n === 1
              ? "Its recording, scores and reviews are"
              : "Their recordings, scores and reviews are"}{" "}
            deleted for good. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              run(
                () => deleteCalls({ orgId, callIds }),
                () => {
                  onOpenChange(false);
                  onDone();
                },
              )
            }
          >
            {pending
              ? "Deleting…"
              : n === 1
                ? "Delete call"
                : `Delete ${n} calls`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CallsTable({
  orgId,
  orgSlug,
  list,
  rows,
  total,
  sort,
  dir,
  sortHrefs,
  can,
  agents,
  emptyMessage = "No calls to show.",
}: {
  orgId: string;
  orgSlug: string;
  list: CallList;
  rows: CallTableRow[];
  total: number;
  sort: CallSort;
  dir: SortDir;
  sortHrefs: Record<CallSort, string>;
  can: CallTablePermissions;
  agents: { id: string; name: string }[];
  /** What the table says when no call matches. */
  emptyMessage?: string;
}) {
  const audited = list === "audited";
  const selectable =
    can.viewAll && (can.audit || can.upload || can.remove || can.export);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // The chosen calls stay while a dialog closes, so its text doesn't change as it fades out.
  const [dialog, setDialog] = useState<{
    kind: "assign" | "delete";
    ids: string[];
    open: boolean;
  } | null>(null);
  const openDialog = (kind: "assign" | "delete", ids: string[]) =>
    setDialog({ kind, ids, open: true });
  const closeDialog = () => setDialog((d) => (d ? { ...d, open: false } : d));
  const { pending, run } = useRun();

  // Only calls still on the page count as selected (after a refresh, deletes or a new page).
  const selectedRows = useMemo(
    () => rows.filter((r) => picked.has(r.id)),
    [rows, picked],
  );
  const selected = selectedRows.map((r) => r.id);
  const allPicked = rows.length > 0 && selectedRows.length === rows.length;
  const clear = () => setPicked(new Set());
  const toggle = (id: string, on: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const ready = selectedRows.filter((r) => r.status === "transcribed").length;
  const failed = selectedRows.filter((r) => r.status === "failed").length;
  const callHref = (id: string) => `/app/${orgSlug}/calls/${id}`;
  const colCount =
    (selectable ? 1 : 0) + (can.viewAll ? 2 : 0) + (audited ? 2 : 0) + 6;

  return (
    <div className="bg-card min-w-0 rounded-lg border">
      <div
        className="flex min-h-12 flex-wrap items-center gap-2 border-b px-4 py-2 text-sm"
        aria-live="polite"
      >
        {selected.length === 0 ? (
          <span className="text-muted-foreground">
            {total.toLocaleString("en")} call{total === 1 ? "" : "s"}
          </span>
        ) : (
          <>
            <span className="font-medium">{selected.length} selected</span>
            <span className="bg-border mx-1 h-5 w-px" aria-hidden="true" />
            {!audited && can.audit && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending || ready === 0}
                title={
                  ready === 0 ? "Only prepared calls can be audited" : undefined
                }
                onClick={() =>
                  run(() => auditCalls({ orgId, callIds: selected }), clear)
                }
              >
                <ClipboardCheck /> Audit{ready ? ` ${ready}` : ""}
              </Button>
            )}
            {!audited && can.upload && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending || failed === 0}
                title={
                  failed === 0 ? "Only failed calls can be retried" : undefined
                }
                onClick={() =>
                  run(() => retryCalls({ orgId, callIds: selected }), clear)
                }
              >
                <RotateCw /> Retry{failed ? ` ${failed}` : ""}
              </Button>
            )}
            {can.upload && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => openDialog("assign", selected)}
              >
                <UserRound /> Change agent
              </Button>
            )}
            {can.export && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => downloadCsv(selectedRows)}
              >
                <Download /> Export CSV
              </Button>
            )}
            {can.remove && (
              <Button
                size="sm"
                variant="outline"
                className="text-destructive hover:text-destructive"
                disabled={pending}
                onClick={() => openDialog("delete", selected)}
              >
                <Trash2 /> Delete
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={clear}
            >
              <X /> Clear selection
            </Button>
          </>
        )}
      </div>
      <Table bare label={audited ? "Audited calls" : "Calls waiting for audit"}>
        <THead>
          <tr>
            {selectable && (
              <TH className="w-10">
                <SelectAll
                  checked={allPicked}
                  indeterminate={selectedRows.length > 0 && !allPicked}
                  onChange={(on) =>
                    setPicked(on ? new Set(rows.map((r) => r.id)) : new Set())
                  }
                />
              </TH>
            )}
            <TH>Call ID</TH>
            {can.viewAll && (
              <SortHeader
                label="Agent"
                sortKey="agent"
                sort={sort}
                dir={dir}
                href={sortHrefs.agent}
              />
            )}
            <SortHeader
              label="Date"
              sortKey="date"
              sort={sort}
              dir={dir}
              href={sortHrefs.date}
            />
            <SortHeader
              label="Duration"
              sortKey="duration"
              sort={sort}
              dir={dir}
              href={sortHrefs.duration}
              align="right"
            />
            {can.viewAll && <TH>Department</TH>}
            <TH>Language</TH>
            {audited && (
              <SortHeader
                label="QA score"
                sortKey="score"
                sort={sort}
                dir={dir}
                href={sortHrefs.score}
              />
            )}
            {audited && <TH>Compliance</TH>}
            <TH>Status</TH>
            <TH>
              <span className="sr-only">Actions</span>
            </TH>
          </tr>
        </THead>
        <TBody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={colCount} className="px-4 py-10 text-center">
                <span className="text-muted-foreground text-sm">
                  {emptyMessage}
                </span>
              </td>
            </tr>
          )}
          {rows.map((r) => {
            const isPicked = picked.has(r.id);
            return (
              <TR
                key={r.id}
                className={cn(isPicked && "bg-muted/50 hover:bg-muted/50")}
              >
                {selectable && (
                  <TD className="w-10">
                    <input
                      type="checkbox"
                      aria-label={`Select call ${r.shortId}`}
                      className="accent-foreground size-4 align-middle"
                      checked={isPicked}
                      onChange={(e) => toggle(r.id, e.target.checked)}
                    />
                  </TD>
                )}
                <TD className="max-w-[260px]">
                  <Link
                    href={callHref(r.id)}
                    className="font-mono text-[13px] font-medium hover:underline"
                  >
                    {r.shortId}
                  </Link>
                  <span
                    className="text-muted-foreground block truncate text-xs"
                    title={r.name}
                  >
                    {r.name}
                  </span>
                </TD>
                {can.viewAll && (
                  <TD className="whitespace-nowrap">
                    {r.agentName ?? (
                      <span className="text-muted-foreground">Unassigned</span>
                    )}
                  </TD>
                )}
                <TD className="whitespace-nowrap" title={r.stamp}>
                  {r.date}
                </TD>
                <TD align="right">{r.duration ?? "—"}</TD>
                {can.viewAll && (
                  <TD className="text-muted-foreground whitespace-nowrap">
                    {r.department ?? "—"}
                  </TD>
                )}
                <TD className="whitespace-nowrap">{r.language ?? "—"}</TD>
                {audited && (
                  <TD>
                    <Score row={r} />
                  </TD>
                )}
                {audited && (
                  <TD>
                    {r.compliance ? (
                      <CallComplianceBadge compliance={r.compliance} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TD>
                )}
                <TD>
                  <CallStatusBadge status={r.status} />
                </TD>
                <TD align="right" className="w-12">
                  <RowMenu
                    row={r}
                    orgId={orgId}
                    href={callHref(r.id)}
                    can={can}
                    onAssign={() => openDialog("assign", [r.id])}
                    onDelete={() => openDialog("delete", [r.id])}
                  />
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
      <AssignDialog
        orgId={orgId}
        callIds={dialog?.kind === "assign" ? dialog.ids : []}
        agents={agents}
        open={dialog?.kind === "assign" && dialog.open}
        onOpenChange={(o) => !o && closeDialog()}
        onDone={clear}
      />
      <DeleteDialog
        orgId={orgId}
        callIds={dialog?.kind === "delete" ? dialog.ids : []}
        open={dialog?.kind === "delete" && dialog.open}
        onOpenChange={(o) => !o && closeDialog()}
        onDone={clear}
      />
    </div>
  );
}

function RowMenu({
  row,
  orgId,
  href,
  can,
  onAssign,
  onDelete,
}: {
  row: CallTableRow;
  orgId: string;
  href: string;
  can: CallTablePermissions;
  onAssign: () => void;
  onDelete: () => void;
}) {
  const { pending, run } = useRun();
  const auditPrepared = row.status === "transcribed" && can.audit;
  const auditSkipped = row.status === "not_sampled" && can.upload;
  const retry = row.status === "failed" && can.upload;
  const assign = can.upload && can.viewAll;
  const hasMore =
    auditPrepared || auditSkipped || retry || assign || can.remove;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={pending}
          aria-label={`Actions for call ${row.shortId}`}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href={href}>Open call</Link>
        </DropdownMenuItem>
        {(auditPrepared || auditSkipped) && (
          <DropdownMenuItem
            onSelect={() =>
              run(() =>
                auditPrepared
                  ? auditCalls({ orgId, callIds: [row.id] })
                  : auditCallNow(row.id),
              )
            }
          >
            Audit this call
          </DropdownMenuItem>
        )}
        {retry && (
          <DropdownMenuItem onSelect={() => run(() => retryCall(row.id))}>
            Retry
          </DropdownMenuItem>
        )}
        {assign && (
          <DropdownMenuItem onSelect={onAssign}>Change agent…</DropdownMenuItem>
        )}
        {can.remove && hasMore && <DropdownMenuSeparator />}
        {can.remove && (
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            Delete call…
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
