"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { createOrganization } from "../org-actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { fieldErrors } from "@/lib/validation/auth";
import {
  CALL_LANGUAGES,
  CALL_SOURCES,
  COUNTRIES,
  createOrgSchema,
  INDUSTRIES,
  PRIMARY_GOALS,
  QA_COVERAGE,
  VOLUME_BANDS,
  workspaceProfileSchema,
} from "@/lib/validation/org";
import { cn } from "@/lib/utils";

type Values = {
  name: string;
  industry: string;
  country: string;
  contactRole: string;
  agentCount: string;
  qaAnalystCount: string;
  supervisorCount: string;
  expectedMonthlyCalls: string;
  callLanguages: string[];
  callSource: string;
  qaCoverage: string;
  primaryGoal: string;
};

const STEPS = [
  {
    title: "Tell us about your company",
    lead: "This names your workspace. You can change it later in Settings.",
    fields: ["name", "industry", "country", "contactRole"],
  },
  {
    title: "Who works on your calls",
    lead: "Rough numbers are fine. They size your dashboards and the leaderboard.",
    fields: [
      "agentCount",
      "qaAnalystCount",
      "supervisorCount",
      "expectedMonthlyCalls",
    ],
  },
  {
    title: "How you work today",
    lead: "So the first scorecard and transcripts fit your calls.",
    fields: ["callLanguages", "callSource", "qaCoverage", "primaryGoal"],
  },
] as const;

/** Each step checked on its own before moving on, with the same rules the server applies. */
const STEP_SCHEMAS = [
  createOrgSchema.pick({ name: true, industry: true, country: true }),
  workspaceProfileSchema
    .pick({ agentCount: true, qaAnalystCount: true, supervisorCount: true })
    .merge(createOrgSchema.pick({ expectedMonthlyCalls: true })),
  workspaceProfileSchema.pick({
    callLanguages: true,
    callSource: true,
    qaCoverage: true,
    primaryGoal: true,
  }),
];

export function CreateOrgForm() {
  const [state, action] = useActionState(createOrganization, undefined);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [v, setV] = useState<Values>({
    name: "",
    industry: "",
    country: "TZ",
    contactRole: "",
    agentCount: "",
    qaAnalystCount: "",
    supervisorCount: "",
    expectedMonthlyCalls: "5000",
    callLanguages: ["sw", "en"],
    callSource: "",
    qaCoverage: "",
    primaryGoal: "",
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // Server errors: show them and go back to the first step that has one.
  useEffect(() => {
    if (!state?.errors) return;
    setErrors(state.errors);
    const first = STEPS.findIndex((s) =>
      s.fields.some((f) => state.errors?.[f]),
    );
    if (first >= 0) setStep(first);
  }, [state]);

  // Move focus to the new step's heading so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = true;
  }, [step]);

  const set =
    (k: keyof Values) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setV((p) => ({ ...p, [k]: e.target.value }));
      setErrors((p) => ({ ...p, [k]: "" }));
    };
  const toggleLanguage = (lang: string) => {
    setV((p) => ({
      ...p,
      callLanguages: p.callLanguages.includes(lang)
        ? p.callLanguages.filter((l) => l !== lang)
        : [...p.callLanguages, lang],
    }));
    setErrors((p) => ({ ...p, callLanguages: "" }));
  };

  const check = (i: number) => {
    const r = STEP_SCHEMAS[i]!.safeParse(v);
    if (r.success) return true;
    setErrors(fieldErrors(r.error));
    return false;
  };
  const next = () => {
    if (check(step)) setStep((s) => s + 1);
  };
  // Enter on an earlier step moves on instead of sending the form half-filled.
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (step < STEPS.length - 1) {
      e.preventDefault();
      next();
    } else if (!STEP_SCHEMAS.every((_, i) => check(i))) {
      e.preventDefault();
    }
  };

  const s = STEPS[step]!;
  const last = step === STEPS.length - 1;

  return (
    <form action={action} onSubmit={onSubmit} className="grid gap-8" noValidate>
      <div className="grid gap-4">
        <ol className="grid grid-cols-3 gap-2" aria-label="Setup progress">
          {STEPS.map((st, i) => (
            <li key={st.title} aria-current={i === step ? "step" : undefined}>
              <span
                className={cn(
                  "block h-1 rounded-full transition-colors",
                  i <= step ? "bg-brand" : "bg-border",
                )}
              />
              <span className="sr-only">
                {st.title}
                {i < step ? ", done" : ""}
              </span>
            </li>
          ))}
        </ol>
        <p className="text-muted-foreground text-sm">
          Step {step + 1} of {STEPS.length}
        </p>
        <div className="grid gap-2">
          <h2
            ref={heading}
            tabIndex={-1}
            className="font-serif text-[2rem] leading-[1.1] tracking-[-0.03em] outline-none"
          >
            {s.title}
          </h2>
          <p className="text-muted-foreground">{s.lead}</p>
        </div>
      </div>

      <FormMessage message={state?.message} />

      {/* Every step stays in the form, so one submit sends all the answers. */}
      <fieldset hidden={step !== 0} className="grid gap-5">
        <legend className="sr-only">{STEPS[0].title}</legend>
        <Field
          name="name"
          label="Company name"
          placeholder="e.g. Mwanga Bank Contact Center"
          value={v.name}
          onChange={set("name")}
          error={errors.name}
          autoComplete="organization"
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <NativeSelect
            name="industry"
            label="Industry"
            value={v.industry}
            onChange={set("industry")}
            error={errors.industry}
          >
            <option value="" disabled>
              Choose…
            </option>
            {INDUSTRIES.map((i) => (
              <option key={i.value} value={i.value}>
                {i.label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            name="country"
            label="Country"
            value={v.country}
            onChange={set("country")}
            error={errors.country}
          >
            {COUNTRIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Field
          name="contactRole"
          label="Your role"
          hint="Optional"
          placeholder="e.g. Head of Customer Experience"
          value={v.contactRole}
          onChange={set("contactRole")}
          error={errors.contactRole}
          autoComplete="organization-title"
        />
      </fieldset>

      <fieldset hidden={step !== 1} className="grid gap-5">
        <legend className="sr-only">{STEPS[1].title}</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            name="agentCount"
            label="Agents taking calls"
            type="number"
            inputMode="numeric"
            min={0}
            placeholder="e.g. 40"
            value={v.agentCount}
            onChange={set("agentCount")}
            error={errors.agentCount}
          />
          <Field
            name="qaAnalystCount"
            label="QA analysts"
            type="number"
            inputMode="numeric"
            min={0}
            placeholder="e.g. 3"
            value={v.qaAnalystCount}
            onChange={set("qaAnalystCount")}
            error={errors.qaAnalystCount}
          />
        </div>
        <Field
          name="supervisorCount"
          label="Supervisors and team leads"
          hint="Optional"
          type="number"
          inputMode="numeric"
          min={0}
          placeholder="e.g. 5"
          value={v.supervisorCount}
          onChange={set("supervisorCount")}
          error={errors.supervisorCount}
        />
        <NativeSelect
          name="expectedMonthlyCalls"
          label="Recorded calls per month"
          value={v.expectedMonthlyCalls}
          onChange={set("expectedMonthlyCalls")}
          error={errors.expectedMonthlyCalls}
        >
          {VOLUME_BANDS.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </NativeSelect>
      </fieldset>

      <fieldset hidden={step !== 2} className="grid gap-7">
        <legend className="sr-only">{STEPS[2].title}</legend>
        <fieldset
          className="grid gap-3"
          aria-describedby={
            errors.callLanguages ? "callLanguages-error" : undefined
          }
        >
          <legend className="mb-3 text-sm font-medium">
            Languages your callers use
          </legend>
          <div className="flex flex-wrap gap-2">
            {CALL_LANGUAGES.map((l) => {
              const on = v.callLanguages.includes(l.value);
              return (
                <label
                  key={l.value}
                  className={cn(
                    "has-focus-visible:ring-ring/40 flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors has-focus-visible:ring-[3px]",
                    on
                      ? "border-brand bg-brand-soft text-foreground"
                      : "bg-card hover:bg-muted",
                  )}
                >
                  <input
                    type="checkbox"
                    name="callLanguages"
                    value={l.value}
                    checked={on}
                    onChange={() => toggleLanguage(l.value)}
                    className="sr-only"
                  />
                  {on && (
                    <Check
                      className="text-brand-ink size-3.5"
                      aria-hidden="true"
                    />
                  )}
                  {l.label}
                </label>
              );
            })}
          </div>
          {errors.callLanguages && (
            <p
              id="callLanguages-error"
              className="text-destructive text-sm"
              role="alert"
            >
              {errors.callLanguages}
            </p>
          )}
        </fieldset>

        <NativeSelect
          name="callSource"
          label="Where your recordings come from"
          value={v.callSource}
          onChange={set("callSource")}
          error={errors.callSource}
        >
          <option value="" disabled>
            Choose…
          </option>
          {CALL_SOURCES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          name="qaCoverage"
          label="Calls your team reviews by hand today"
          value={v.qaCoverage}
          onChange={set("qaCoverage")}
          error={errors.qaCoverage}
        >
          <option value="" disabled>
            Choose…
          </option>
          {QA_COVERAGE.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </NativeSelect>

        <fieldset
          className="grid gap-3"
          aria-describedby={
            errors.primaryGoal ? "primaryGoal-error" : undefined
          }
        >
          <legend className="mb-3 text-sm font-medium">
            What you want from Coops first
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {PRIMARY_GOALS.map((g) => {
              const on = v.primaryGoal === g.value;
              return (
                <label
                  key={g.value}
                  className={cn(
                    "has-focus-visible:ring-ring/40 flex cursor-pointer gap-3 rounded-lg border p-3.5 transition-colors has-focus-visible:ring-[3px]",
                    on
                      ? "border-brand bg-brand-soft"
                      : "bg-card hover:bg-muted",
                  )}
                >
                  <input
                    type="radio"
                    name="primaryGoal"
                    value={g.value}
                    checked={on}
                    onChange={set("primaryGoal")}
                    className="accent-brand mt-0.5 size-4 shrink-0"
                  />
                  <span className="grid gap-0.5">
                    <span className="text-sm font-medium">{g.label}</span>
                    <span className="text-muted-foreground text-[0.8125rem]">
                      {g.hint}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          {errors.primaryGoal && (
            <p
              id="primaryGoal-error"
              className="text-destructive text-sm"
              role="alert"
            >
              {errors.primaryGoal}
            </p>
          )}
        </fieldset>
      </fieldset>

      <div className="flex items-center gap-3 border-t pt-6">
        {step > 0 && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setStep((x) => x - 1)}
          >
            <ArrowLeft aria-hidden="true" />
            Back
          </Button>
        )}
        <div className="ml-auto">
          {last ? (
            <SubmitButton className="w-auto">Create workspace</SubmitButton>
          ) : (
            <Button type="button" onClick={next}>
              Continue
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
