"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import {
  addRuleTemplates,
  saveComplianceRule,
  setComplianceRuleActive,
} from "@/app/(app)/compliance-actions";
import { CATEGORY_LABELS, SEVERITY_LABELS } from "@/lib/compliance/findings";
import { RULE_TEMPLATES } from "@/lib/compliance/templates";
import type {
  ComplianceCategory,
  ComplianceSeverity,
} from "@/lib/supabase/database.types";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type RuleDraft = {
  id: string | null;
  title: string;
  description: string;
  category: ComplianceCategory;
  severity: ComplianceSeverity;
  recommendedAction: string;
  failsCall: boolean;
  active: boolean;
};

const EMPTY: RuleDraft = {
  id: null,
  title: "",
  description: "",
  category: "procedure",
  severity: "high",
  recommendedAction: "",
  failsCall: false,
  active: true,
};

const selectClass =
  "border-input bg-card h-9 w-full rounded-md border px-2 text-sm";

/** Create a rule, or edit one when `rule` is given. */
export function RuleDialog({
  orgId,
  rule,
  trigger,
}: {
  orgId: string;
  rule?: RuleDraft;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RuleDraft>(rule ?? EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<RuleDraft>) =>
    setDraft((d) => ({ ...d, ...patch }));

  function save() {
    setError(null);
    start(async () => {
      const res = await saveComplianceRule(orgId, draft.id, {
        title: draft.title,
        description: draft.description,
        category: draft.category,
        severity: draft.severity,
        recommendedAction: draft.recommendedAction,
        failsCall: draft.failsCall,
        active: draft.active,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      toast.success(res.message ?? "Saved.");
      setOpen(false);
      if (!draft.id) setDraft(EMPTY);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setDraft(rule ?? EMPTY);
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {draft.id ? "Edit rule" : "New compliance rule"}
          </DialogTitle>
          <DialogDescription>
            Write it the way a QA lead would explain it to a new agent. The AI
            marks each call passed, failed, not applicable or unclear, and
            unclear or low-confidence results go to a reviewer.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="rule-title">Rule</Label>
            <Input
              id="rule-title"
              value={draft.title}
              maxLength={160}
              placeholder="Verify the customer's identity before discussing the account"
              onChange={(e) => set({ title: e.target.value })}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="rule-desc">
              What the agent must or must not do
            </Label>
            <Textarea
              id="rule-desc"
              value={draft.description}
              maxLength={2000}
              rows={4}
              placeholder="Name the exact steps or statements, and say when the rule does not apply."
              onChange={(e) => set({ description: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="rule-category">Type</Label>
              <select
                id="rule-category"
                className={selectClass}
                value={draft.category}
                onChange={(e) =>
                  set({ category: e.target.value as ComplianceCategory })
                }
              >
                {Object.entries(CATEGORY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="rule-severity">Severity</Label>
              <select
                id="rule-severity"
                className={selectClass}
                value={draft.severity}
                onChange={(e) =>
                  set({ severity: e.target.value as ComplianceSeverity })
                }
              >
                {Object.entries(SEVERITY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="rule-action">
              Recommended action when it is breached
            </Label>
            <Input
              id="rule-action"
              value={draft.recommendedAction}
              maxLength={500}
              placeholder="Coach the agent on the verification steps."
              onChange={(e) => set({ recommendedAction: e.target.value })}
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-foreground mt-1"
              checked={draft.failsCall}
              onChange={(e) => set({ failsCall: e.target.checked })}
            />
            <span>
              A breach fails the call
              <span className="text-muted-foreground block text-xs">
                The QA score itself doesn&apos;t change. Critical and high
                breaches raise an alert either way.
              </span>
            </span>
          </label>
          {error && (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving…" : draft.id ? "Save rule" : "Add rule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewRuleButton({ orgId }: { orgId: string }) {
  return (
    <RuleDialog
      orgId={orgId}
      trigger={
        <Button>
          <Plus aria-hidden /> New rule
        </Button>
      }
    />
  );
}

/** Pick common rules to start from; the wording can be edited afterwards. */
export function StarterRulesDialog({
  orgId,
  existingKeys,
  variant = "outline",
}: {
  orgId: string;
  existingKeys: string[];
  variant?: "outline" | "default";
}) {
  const router = useRouter();
  const available = RULE_TEMPLATES.filter((t) => !existingKeys.includes(t.key));
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(available.map((t) => t.key));
  const [pending, start] = useTransition();

  if (available.length === 0) return null;

  function add() {
    start(async () => {
      const res = await addRuleTemplates(orgId, picked);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message ?? "Rules added.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setPicked(available.map((t) => t.key));
      }}
    >
      <DialogTrigger asChild>
        <Button variant={variant}>Add common rules</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Common contact-center rules</DialogTitle>
          <DialogDescription>
            Generic starting points. Edit each one afterwards to name your own
            verification steps, fees and procedures.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid max-h-[50vh] gap-2 overflow-y-auto">
          {available.map((t) => (
            <li key={t.key}>
              <label className="has-[:checked]:border-foreground/40 flex cursor-pointer gap-3 rounded-md border p-3">
                <input
                  type="checkbox"
                  className="accent-foreground mt-0.5"
                  checked={picked.includes(t.key)}
                  onChange={(e) =>
                    setPicked((p) =>
                      e.target.checked
                        ? [...p, t.key]
                        : p.filter((k) => k !== t.key),
                    )
                  }
                />
                <span className="grid gap-0.5">
                  <span className="text-sm font-medium">{t.title}</span>
                  <span className="text-muted-foreground text-xs">
                    {CATEGORY_LABELS[t.category]} ·{" "}
                    {SEVERITY_LABELS[t.severity]}
                    {t.failsCall ? " · fails the call" : ""}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={add} disabled={pending || picked.length === 0}>
            {pending
              ? "Adding…"
              : `Add ${picked.length} ${picked.length === 1 ? "rule" : "rules"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Switch a rule on or off. Past results stay either way. */
export function RuleSwitch({
  orgId,
  ruleId,
  title,
  active,
}: {
  orgId: string;
  ruleId: string;
  title: string;
  active: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={`Check "${title}" on new audits`}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await setComplianceRuleActive(orgId, ruleId, !active);
          if (!res.ok) toast.error(res.message);
          router.refresh();
        })
      }
      className={cn(
        "focus-visible:ring-ring/40 relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors outline-none focus-visible:ring-[3px] disabled:opacity-60",
        active ? "bg-pass" : "bg-input",
      )}
    >
      <span
        className={cn(
          "bg-background size-4 rounded-full shadow-sm transition-transform",
          active ? "translate-x-[18px]" : "translate-x-0.5",
        )}
      />
    </button>
  );
}
