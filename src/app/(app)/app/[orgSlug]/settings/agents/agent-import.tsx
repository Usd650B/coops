"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileSpreadsheet, PhoneCall, Upload } from "lucide-react";
import {
  importAgentRows,
  importPlatformAgents,
  previewPlatformAgents,
  type ImportOutcome,
  type PlatformPreview,
} from "@/app/(app)/agents-actions";
import {
  cellsToStrings,
  COLUMN_LABELS,
  guessColumns,
  MAX_IMPORT_ROWS,
  parseDelimited,
  planAgentImport,
  rowsFromSheet,
  TEMPLATE_CSV,
  type ColumnField,
  type ColumnMap,
  type ExistingAgent,
  type Member,
  type RowResult,
  type RowStatus,
} from "@/lib/agents/import";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

type Connection = { id: string; label: string };

const STATUS: Record<RowStatus, { label: string; className: string }> = {
  add: { label: "New", className: "bg-pass-soft text-pass" },
  update: {
    label: "Update",
    className: "bg-secondary text-secondary-foreground",
  },
  same: { label: "No change", className: "text-muted-foreground border" },
  error: { label: "Skipped", className: "bg-alert-soft text-alert" },
};

function StatusTag({ status }: { status: RowStatus }) {
  const s = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        s.className,
      )}
    >
      {s.label}
    </span>
  );
}

export function AgentImport({
  orgId,
  existing,
  members,
  connections,
}: {
  orgId: string;
  existing: ExistingAgent[];
  members: Member[];
  connections: Connection[];
}) {
  const [tab, setTab] = useState<"sheet" | "platform">(
    connections.length ? "platform" : "sheet",
  );
  return (
    <div className="grid gap-4">
      <div
        role="tablist"
        aria-label="Import from"
        className="bg-muted inline-flex w-fit gap-1 rounded-lg p-1"
      >
        {(
          [
            ["sheet", "Spreadsheet", FileSpreadsheet],
            ["platform", "Phone system", PhoneCall],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm whitespace-nowrap",
              tab === key
                ? "bg-card font-medium shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {tab === "sheet" ? (
        <SheetImport orgId={orgId} existing={existing} members={members} />
      ) : (
        <PlatformImport orgId={orgId} connections={connections} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function downloadTemplate() {
  const url = URL.createObjectURL(
    new Blob([TEMPLATE_CSV], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "coops-agents-template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

async function readFile(file: File): Promise<string[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/web-worker");
    return cellsToStrings((await readSheet(file)) as unknown[][]);
  }
  if (/\.xls$/i.test(file.name))
    throw new Error(
      "Old .xls files can't be read. Save it as .xlsx or CSV and try again.",
    );
  return parseDelimited(await file.text());
}

function SheetImport({
  orgId,
  existing,
  members,
}: {
  orgId: string;
  existing: ExistingAgent[];
  members: Member[];
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; sheet: string[][] } | null>(
    null,
  );
  const [map, setMap] = useState<ColumnMap>({});
  const [readError, setReadError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [pending, start] = useTransition();

  const rows = useMemo(
    () => (file ? rowsFromSheet(file.sheet, map) : []),
    [file, map],
  );
  const plan = useMemo(
    () =>
      planAgentImport(existing, rows, {
        source: "spreadsheet",
        overwriteIds: true,
        members,
      }),
    [existing, rows, members],
  );
  const hasName = map.name !== undefined || map.firstName !== undefined;
  const toSave = plan.counts.add + plan.counts.update;

  async function onFile(f: File | undefined) {
    setOutcome(null);
    setReadError(null);
    if (!f) return;
    try {
      const sheet = await readFile(f);
      if (sheet.length < 2) {
        setFile(null);
        setReadError(
          "That file has no agent rows. The first row should be the column names.",
        );
        return;
      }
      if (sheet.length - 1 > MAX_IMPORT_ROWS) {
        setFile(null);
        setReadError(
          `That file has ${sheet.length - 1} rows. Import up to ${MAX_IMPORT_ROWS} agents at a time.`,
        );
        return;
      }
      setFile({ name: f.name, sheet });
      setMap(guessColumns(sheet[0]!));
    } catch (err) {
      setFile(null);
      setReadError(
        err instanceof Error && err.message.startsWith("Old .xls")
          ? err.message
          : "That file couldn't be read. Use an Excel (.xlsx) or CSV file.",
      );
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  function submit() {
    start(async () => {
      const res = await importAgentRows(
        orgId,
        rows.map(({ line, name, externalId, filenamePattern, email }) => ({
          line,
          name,
          externalId,
          filenamePattern,
          email,
        })),
      );
      setOutcome(res);
      if (res.ok) {
        toast.success(res.message);
        setFile(null);
        router.refresh();
      } else toast.error(res.message);
    });
  }

  const header = file?.sheet[0] ?? [];
  const fields: ColumnField[] = [
    "name",
    "firstName",
    "lastName",
    "externalId",
    "email",
    "filenamePattern",
  ];

  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground text-sm">
        Upload an Excel (.xlsx) or CSV file with one agent per row. A{" "}
        <strong className="text-foreground font-medium">Name</strong> column is
        required;{" "}
        <strong className="text-foreground font-medium">Agent ID</strong> (as it
        appears in recording file names), Email (links their Coops login) and
        File name pattern are optional. Agents already in Coops are updated, not
        duplicated.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          id="agent-file"
          type="file"
          accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <Button type="button" onClick={() => input.current?.click()}>
          <Upload /> {file ? "Choose another file" : "Choose a file"}
        </Button>
        <Button type="button" variant="outline" onClick={downloadTemplate}>
          <Download /> Download template
        </Button>
      </div>
      {readError && (
        <p className="text-alert text-sm" role="alert">
          {readError}
        </p>
      )}

      {file && (
        <div className="grid gap-4">
          <div className="grid gap-1">
            <p className="text-sm font-medium">{file.name}</p>
            <p className="text-muted-foreground text-xs">
              {file.sheet.length - 1} rows. Check which column holds what:
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {fields.map((f) => (
              <NativeSelect
                key={f}
                id={`map-${f}`}
                name={`map-${f}`}
                label={COLUMN_LABELS[f]}
                value={map[f] ?? ""}
                onChange={(e) =>
                  setMap((m) => ({
                    ...m,
                    [f]:
                      e.target.value === ""
                        ? undefined
                        : Number(e.target.value),
                  }))
                }
              >
                <option value="">Not in file</option>
                {header.map((h, i) => (
                  <option key={i} value={i}>
                    {h || `Column ${i + 1}`}
                  </option>
                ))}
              </NativeSelect>
            ))}
          </div>
          {!hasName ? (
            <p className="text-alert text-sm" role="alert">
              Choose the column with the agents&apos; names (or first and last
              name).
            </p>
          ) : (
            <>
              <Summary counts={plan.counts} />
              <PreviewTable results={plan.results} />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  onClick={submit}
                  disabled={pending || toSave === 0}
                >
                  {pending
                    ? "Importing…"
                    : toSave
                      ? `Import ${toSave} agent${toSave === 1 ? "" : "s"}`
                      : "Nothing to import"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setFile(null)}
                  disabled={pending}
                >
                  Cancel
                </Button>
              </div>
            </>
          )}
        </div>
      )}
      {outcome?.ok && outcome.errors.length > 0 && (
        <Skipped errors={outcome.errors} />
      )}
    </div>
  );
}

function Summary({ counts }: { counts: Record<RowStatus, number> }) {
  const parts: [RowStatus, string][] = [
    ["add", "new"],
    ["update", "to update"],
    ["same", "unchanged"],
    ["error", "skipped"],
  ];
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-live="polite">
      {parts.map(([k, label]) => (
        <span key={k}>
          <strong className="font-semibold tabular-nums">{counts[k]}</strong>{" "}
          {label}
        </span>
      ))}
    </p>
  );
}

function PreviewTable({ results }: { results: RowResult[] }) {
  // Problems first, so they're seen before importing.
  const order: Record<RowStatus, number> = {
    error: 0,
    add: 1,
    update: 2,
    same: 3,
  };
  const sorted = [...results].sort(
    (a, b) => order[a.status] - order[b.status] || a.line - b.line,
  );
  const shown = sorted.slice(0, 200);
  return (
    <div className="max-h-96 overflow-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 sticky top-0 text-left text-xs">
          <tr>
            <th className="px-3 py-2 font-medium">Row</th>
            <th className="px-3 py-2 font-medium">Name</th>
            <th className="px-3 py-2 font-medium">Result</th>
            <th className="px-3 py-2 font-medium">Details</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {shown.map((r) => (
            <tr key={r.line}>
              <td className="text-muted-foreground px-3 py-2 tabular-nums">
                {r.line}
              </td>
              <td className="px-3 py-2">{r.name || "—"}</td>
              <td className="px-3 py-2">
                <StatusTag status={r.status} />
              </td>
              <td className="text-muted-foreground px-3 py-2 text-xs">
                {r.note}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length > shown.length && (
        <p className="text-muted-foreground border-t px-3 py-2 text-xs">
          Showing {shown.length} of {sorted.length} rows.
        </p>
      )}
    </div>
  );
}

function Skipped({ errors }: { errors: RowResult[] }) {
  return (
    <div className="grid gap-2" role="status">
      <p className="text-sm font-medium">
        {errors.length} row{errors.length === 1 ? " was" : "s were"} skipped:
      </p>
      <ul className="text-muted-foreground grid gap-1 text-xs">
        {errors.slice(0, 50).map((e) => (
          <li key={`${e.line}-${e.note}`}>
            Row {e.line}
            {e.name ? ` (${e.name})` : ""}: {e.note}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------

function PlatformImport({
  orgId,
  connections,
}: {
  orgId: string;
  connections: Connection[];
}) {
  const router = useRouter();
  const [connectionId, setConnectionId] = useState(connections[0]?.id ?? "");
  const [preview, setPreview] = useState<PlatformPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [loading, startLoad] = useTransition();
  const [saving, startSave] = useTransition();
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  if (!connections.length) {
    return (
      <p className="text-muted-foreground text-sm">
        No phone system is connected yet. Connect Amazon Connect or Genesys
        Cloud in{" "}
        <a
          href="connections"
          className="text-foreground underline underline-offset-4"
        >
          Settings → Phone systems
        </a>
        , then import its agents here in one step.
      </p>
    );
  }

  function load() {
    setOutcome(null);
    startLoad(async () => {
      const res = await previewPlatformAgents(orgId, connectionId);
      setPreview(res);
      if (res.ok)
        setSelected(
          new Set(
            res.agents
              .filter((a) => a.status === "add" || a.status === "update")
              .map((a) => a.platformUserId),
          ),
        );
    });
  }

  function submit() {
    startSave(async () => {
      const res = await importPlatformAgents(orgId, connectionId, [
        ...selected,
      ]);
      setOutcome(res);
      if (res.ok) {
        toast.success(res.message);
        setPreview(null);
        router.refresh();
      } else toast.error(res.message);
    });
  }

  const agents = preview?.ok ? preview.agents : [];
  const q = query.trim().toLowerCase();
  const visible = q
    ? agents.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          (a.username ?? "").toLowerCase().includes(q),
      )
    : agents;
  const selectable = (s: RowStatus) => s === "add" || s === "update";
  const allVisibleSelected =
    visible.filter((a) => selectable(a.status)).length > 0 &&
    visible
      .filter((a) => selectable(a.status))
      .every((a) => selected.has(a.platformUserId));

  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground text-sm">
        Reads the users in your phone system so you can pick who to add. Each
        agent is linked to their phone-system user, so their calls are assigned
        to them automatically and importing again only adds new people. Nothing
        is changed in the phone system.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        {connections.length > 1 && (
          <NativeSelect
            id="import-connection"
            name="connection"
            label="Phone system"
            value={connectionId}
            onChange={(e) => {
              setConnectionId(e.target.value);
              setPreview(null);
            }}
            className="min-w-56"
          >
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </NativeSelect>
        )}
        <Button type="button" onClick={load} disabled={loading || saving}>
          <PhoneCall />
          {loading
            ? "Reading agents…"
            : preview?.ok
              ? "Read again"
              : `Read agents from ${connections.length > 1 ? "phone system" : connections[0]!.label}`}
        </Button>
      </div>

      {preview && !preview.ok && (
        <p className="text-alert text-sm" role="alert">
          {preview.message}
        </p>
      )}

      {preview?.ok && (
        <div className="grid gap-3">
          <Summary
            counts={agents.reduce(
              (c, a) => ({ ...c, [a.status]: c[a.status] + 1 }),
              { add: 0, update: 0, same: 0, error: 0 } as Record<
                RowStatus,
                number
              >,
            )}
          />
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or username"
              aria-label="Search agents"
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/40 h-9 w-full max-w-xs rounded-md border px-3 text-sm outline-none focus-visible:ring-[3px]"
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary size-4"
                checked={allVisibleSelected}
                onChange={(e) =>
                  setSelected((s) => {
                    const next = new Set(s);
                    for (const a of visible)
                      if (selectable(a.status)) {
                        if (e.target.checked) next.add(a.platformUserId);
                        else next.delete(a.platformUserId);
                      }
                    return next;
                  })
                }
              />
              Select all{q ? " shown" : ""}
            </label>
          </div>
          <ul className="max-h-96 divide-y overflow-auto rounded-lg border">
            {visible.map((a) => (
              <li key={a.platformUserId}>
                <label
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 text-sm",
                    selectable(a.status) && "hover:bg-muted/50 cursor-pointer",
                  )}
                >
                  <input
                    type="checkbox"
                    className="accent-primary size-4"
                    disabled={!selectable(a.status)}
                    checked={selected.has(a.platformUserId)}
                    onChange={(e) =>
                      setSelected((s) => {
                        const next = new Set(s);
                        if (e.target.checked) next.add(a.platformUserId);
                        else next.delete(a.platformUserId);
                        return next;
                      })
                    }
                  />
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate">{a.name}</span>
                    {(a.username || a.note) && (
                      <span className="text-muted-foreground truncate text-xs">
                        {[a.username, a.note].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </span>
                  <StatusTag status={a.status} />
                </label>
              </li>
            ))}
            {!visible.length && (
              <li className="text-muted-foreground px-3 py-4 text-sm">
                No agents match “{query}”.
              </li>
            )}
          </ul>
          <div>
            <Button
              type="button"
              onClick={submit}
              disabled={saving || selected.size === 0}
            >
              {saving
                ? "Importing…"
                : `Import ${selected.size} agent${selected.size === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      )}
      {outcome?.ok && outcome.errors.length > 0 && (
        <Skipped errors={outcome.errors} />
      )}
    </div>
  );
}
