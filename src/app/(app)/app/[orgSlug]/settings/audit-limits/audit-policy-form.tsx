"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveAuditPolicy } from "@/app/(app)/connections-actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

export type PolicyValues = {
  mode: "all" | "sample";
  samplePercent: string;
  capCount: string;
  capPeriod: "day" | "week" | "month";
  agentMinimum: string;
  agentMinimumPeriod: "day" | "week" | "month";
  minDurationSeconds: string;
  applyToUploads: boolean;
};

const PERIODS = [
  { value: "day", label: "per day" },
  { value: "week", label: "per week" },
  { value: "month", label: "per month" },
];

export function AuditPolicyForm({
  orgId,
  initial,
}: {
  orgId: string;
  initial: PolicyValues;
}) {
  const [state, action] = useActionState(saveAuditPolicy, undefined);
  const [mode, setMode] = useState(initial.mode);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      toast.success("Audit limits saved.");
      router.refresh();
    }
  }, [state, router]);
  const v = state?.values;
  const e = state?.errors;
  const val = (k: keyof PolicyValues) =>
    (v?.[k] ?? String(initial[k] ?? "")) as string;

  return (
    <form action={action} className="grid gap-6" noValidate>
      <input type="hidden" name="orgId" value={orgId} />
      {/* The radios only drive state; React's post-action form reset can't change this. */}
      <input type="hidden" name="mode" value={mode} />
      <FormMessage message={state?.message} ok={state?.ok} />

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">
          Which calls does Coops audit?
        </legend>
        {(
          [
            {
              value: "all",
              title: "Every call",
              body: "Each call that arrives is transcribed and scored.",
            },
            {
              value: "sample",
              title: "A set number or share of calls",
              body: "Coops picks calls evenly through the day. The rest are listed as “Not audited” and their audio is kept for 7 days in case you want to audit one.",
            },
          ] as const
        ).map((o) => (
          <label
            key={o.value}
            className={cn(
              "flex cursor-pointer gap-3 rounded-lg border p-3",
              mode === o.value && "border-brand-ink bg-muted/50",
            )}
          >
            <input
              type="radio"
              name="mode-choice"
              value={o.value}
              defaultChecked={(v?.mode ?? initial.mode) === o.value}
              onChange={() => setMode(o.value)}
              className="accent-brand-ink mt-1"
            />
            <span className="grid gap-0.5">
              <span className="text-sm font-medium">{o.title}</span>
              <span className="text-muted-foreground text-xs">{o.body}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {mode === "sample" && (
        <div className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <Field
              name="capCount"
              label="Audit at most"
              inputMode="numeric"
              placeholder="e.g. 200"
              hint="calls"
              defaultValue={val("capCount")}
              error={e?.capCount}
            />
            <NativeSelect
              name="capPeriod"
              label="Period"
              defaultValue={val("capPeriod")}
              error={e?.capPeriod}
            >
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <Field
            name="samplePercent"
            label="Or audit this share of calls"
            inputMode="numeric"
            placeholder="e.g. 10"
            hint="% — optional"
            defaultValue={val("samplePercent")}
            error={e?.samplePercent}
          />
          <p className="text-muted-foreground -mt-2 text-xs">
            With both, Coops audits that share of calls and stops at the limit.
            With only a limit, Coops spreads it across the period based on your
            recent call volume.
          </p>
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <Field
              name="agentMinimum"
              label="At least this many per agent"
              inputMode="numeric"
              placeholder="e.g. 5"
              hint="optional"
              defaultValue={val("agentMinimum")}
              error={e?.agentMinimum}
            />
            <NativeSelect
              name="agentMinimumPeriod"
              label="Period"
              defaultValue={val("agentMinimumPeriod")}
            >
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <p className="text-muted-foreground -mt-2 text-xs">
            Agents below their minimum get their next calls audited even past
            the limit, so every agent gets feedback.
          </p>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="applyToUploads"
              defaultChecked={
                v ? v.applyToUploads === "on" : initial.applyToUploads
              }
              className="accent-brand-ink mt-1"
            />
            <span className="grid gap-0.5">
              <span>Apply to uploaded calls too</span>
              <span className="text-muted-foreground text-xs">
                Off: calls you upload by hand are always audited (they still
                count toward the limit).
              </span>
            </span>
          </label>
        </div>
      )}

      <Field
        name="minDurationSeconds"
        label="Skip calls shorter than"
        inputMode="numeric"
        placeholder="0"
        hint="seconds"
        defaultValue={val("minDurationSeconds")}
        error={e?.minDurationSeconds}
        className="max-w-xs"
      />

      <SubmitButton className="w-fit">Save audit limits</SubmitButton>
    </form>
  );
}
