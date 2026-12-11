"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setScorecardScope } from "@/app/(app)/scorecards-actions";
import { SEVERITY_LABELS } from "@/lib/compliance/findings";
import type { ComplianceSeverity } from "@/lib/supabase/database.types";

const DIRECTIONS = [
  { value: "inbound", label: "Inbound calls" },
  { value: "outbound", label: "Outbound calls" },
];

type RuleOption = {
  id: string;
  title: string;
  severity: ComplianceSeverity;
  failsCall: boolean;
};

export function ScopeForm({
  orgId,
  orgSlug,
  scorecardId,
  canEdit,
  isDefault,
  departments,
  initialDepartmentIds,
  initialCallTypes,
  knownQueues,
  rules,
  initialRuleIds,
}: {
  orgId: string;
  orgSlug: string;
  scorecardId: string;
  canEdit: boolean;
  isDefault: boolean;
  departments: { id: string; name: string }[];
  initialDepartmentIds: string[];
  initialCallTypes: string[];
  /** Queue or service names seen on recent calls, to pick from. */
  knownQueues: string[];
  /** Active compliance rules. */
  rules: RuleOption[];
  initialRuleIds: string[];
}) {
  const router = useRouter();
  const [deptIds, setDeptIds] = useState<string[]>(initialDepartmentIds);
  const [types, setTypes] = useState<string[]>(initialCallTypes);
  const [queue, setQueue] = useState("");
  const [onlySome, setOnlySome] = useState(initialRuleIds.length > 0);
  const [ruleIds, setRuleIds] = useState<string[]>(initialRuleIds);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const ro = !canEdit;

  const toggle = (list: string[], v: string, on: boolean) =>
    on ? [...new Set([...list, v])] : list.filter((x) => x !== v);
  const hasType = (t: string) =>
    types.some((x) => x.toLowerCase() === t.toLowerCase());
  const queues = types.filter(
    (t) => !DIRECTIONS.some((d) => d.value === t.toLowerCase()),
  );

  function addQueue(name: string) {
    const v = name.trim();
    if (!v || hasType(v)) return;
    setTypes((prev) => [...prev, v]);
    setQueue("");
    setDirty(true);
  }

  function save() {
    start(async () => {
      const res = await setScorecardScope(orgId, scorecardId, {
        departmentIds: deptIds,
        callTypes: types,
        complianceRuleIds: onlySome ? ruleIds : [],
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message ?? "Saved.");
      setDirty(false);
      router.refresh();
    });
  }

  return (
    <div className="grid max-w-3xl gap-5">
      {isDefault && (
        <p className="bg-muted/60 rounded-md px-3 py-2 text-sm">
          This is the default scorecard: it also scores every call that no other
          scorecard covers.
        </p>
      )}

      <fieldset
        className="bg-card grid gap-3 rounded-lg border p-5"
        disabled={ro}
      >
        <legend className="sr-only">Departments</legend>
        <div>
          <h3 className="text-sm font-medium">Departments</h3>
          <p className="text-muted-foreground text-sm">
            {deptIds.length === 0
              ? "Applies to every department. Tick departments to limit it."
              : "Applies only to calls by agents in the ticked departments."}
          </p>
        </div>
        {departments.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No departments yet.{" "}
            <Link
              href={`/app/${orgSlug}/teams`}
              className="text-foreground underline-offset-4 hover:underline"
            >
              Add them on Teams &amp; departments
            </Link>
            .
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {departments.map((d) => (
              <label key={d.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-foreground"
                  checked={deptIds.includes(d.id)}
                  onChange={(e) => {
                    setDeptIds((prev) => toggle(prev, d.id, e.target.checked));
                    setDirty(true);
                  }}
                />
                {d.name}
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset
        className="bg-card grid gap-3 rounded-lg border p-5"
        disabled={ro}
      >
        <legend className="sr-only">Call types</legend>
        <div>
          <h3 className="text-sm font-medium">Call types</h3>
          <p className="text-muted-foreground text-sm">
            {types.length === 0
              ? "Applies to every call type. Choose a direction or name queues and services to limit it."
              : "Applies only to calls that match one of these."}
          </p>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {DIRECTIONS.map((d) => (
            <label key={d.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-foreground"
                checked={hasType(d.value)}
                onChange={(e) => {
                  setTypes((prev) =>
                    e.target.checked
                      ? [...prev, d.value]
                      : prev.filter((x) => x.toLowerCase() !== d.value),
                  );
                  setDirty(true);
                }}
              />
              {d.label}
            </label>
          ))}
        </div>
        <div className="grid gap-2">
          <p className="text-muted-foreground text-xs">
            Queues or services, as your phone system names them
          </p>
          {queues.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {queues.map((q) => (
                <li key={q}>
                  <Badge variant="secondary" className="gap-1 pr-1 font-normal">
                    {q}
                    {!ro && (
                      <button
                        type="button"
                        aria-label={`Remove ${q}`}
                        className="hover:text-foreground text-muted-foreground rounded-full"
                        onClick={() => {
                          setTypes((prev) => prev.filter((x) => x !== q));
                          setDirty(true);
                        }}
                      >
                        <X className="size-3" />
                      </button>
                    )}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {!ro && (
            <div className="flex max-w-md gap-2">
              <Input
                value={queue}
                maxLength={60}
                placeholder="For example: Billing, Loans, Retention"
                aria-label="Queue or service name"
                onChange={(e) => setQueue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addQueue(queue);
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => addQueue(queue)}
                disabled={!queue.trim()}
              >
                Add
              </Button>
            </div>
          )}
          {!ro && knownQueues.filter((q) => !hasType(q)).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">
                Seen on recent calls:
              </span>
              {knownQueues
                .filter((q) => !hasType(q))
                .slice(0, 12)
                .map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => addQueue(q)}
                    className="hover:bg-muted inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5"
                  >
                    <Plus className="size-3" aria-hidden /> {q}
                  </button>
                ))}
            </div>
          )}
        </div>
      </fieldset>

      <fieldset
        className="bg-card grid gap-3 rounded-lg border p-5"
        disabled={ro}
      >
        <legend className="sr-only">Compliance checks</legend>
        <div>
          <h3 className="text-sm font-medium">Compliance checks</h3>
          <p className="text-muted-foreground text-sm">
            The rules checked on every call this scorecard scores.{" "}
            <Link
              href={`/app/${orgSlug}/compliance`}
              className="text-foreground underline-offset-4 hover:underline"
            >
              Manage rules
            </Link>
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="rule-scope"
              className="accent-foreground"
              checked={!onlySome}
              onChange={() => {
                setOnlySome(false);
                setDirty(true);
              }}
            />
            All active rules ({rules.length})
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="rule-scope"
              className="accent-foreground"
              checked={onlySome}
              onChange={() => {
                setOnlySome(true);
                setDirty(true);
              }}
            />
            Only the rules ticked below
          </label>
        </div>
        {onlySome &&
          (rules.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              There are no active rules yet.
            </p>
          ) : (
            <ul className="divide-y rounded-md border">
              {rules.map((r) => (
                <li key={r.id}>
                  <label className="flex items-center gap-3 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      className="accent-foreground"
                      checked={ruleIds.includes(r.id)}
                      onChange={(e) => {
                        setRuleIds((prev) =>
                          toggle(prev, r.id, e.target.checked),
                        );
                        setDirty(true);
                      }}
                    />
                    <span className="min-w-0 flex-1">{r.title}</span>
                    <span className="text-muted-foreground text-xs">
                      {SEVERITY_LABELS[r.severity]}
                      {r.failsCall ? " · fails the call" : ""}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ))}
      </fieldset>

      {!ro && (
        <div className="flex items-center gap-3">
          <Button
            type="button"
            onClick={save}
            disabled={
              pending ||
              !dirty ||
              (onlySome && ruleIds.length === 0 && rules.length > 0)
            }
          >
            {pending ? "Saving…" : "Save where it applies"}
          </Button>
          {onlySome && ruleIds.length === 0 && rules.length > 0 && (
            <span className="text-muted-foreground text-xs">
              Tick at least one rule, or check all active rules.
            </span>
          )}
          {dirty && (
            <span className="text-review text-xs">Unsaved changes</span>
          )}
        </div>
      )}
    </div>
  );
}
