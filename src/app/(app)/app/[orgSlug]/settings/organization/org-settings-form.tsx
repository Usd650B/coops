"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import {
  updateCompanyDetails,
  updateOrganization,
  updateTeamProfile,
} from "@/app/(app)/settings-actions";
import type { FormState } from "@/app/(auth)/actions";
import { FormMessage } from "@/components/auth/form-bits";
import {
  Panel,
  PanelDescription,
  PanelFormFooter,
  PanelHeader,
  PanelRows,
  PanelTitle,
  SettingRow,
  Toggle,
  useDirtyForm,
} from "@/components/app/settings-panel";
import { Input } from "@/components/ui/input";
import { SelectControl } from "@/components/ui/native-select";
import {
  CALL_LANGUAGES,
  CALL_SOURCES,
  COUNTRIES,
  INDUSTRIES,
  PRIMARY_GOALS,
  QA_COVERAGE,
  VOLUME_BANDS,
} from "@/lib/validation/org";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** One panel = one form with its own Save, as in the Supabase dashboard. */
function useSettingsForm(action: Action) {
  const [state, formAction] = useActionState(action, undefined);
  const form = useDirtyForm();
  const { saved } = form;
  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message ?? "Saved.");
      saved();
    }
  }, [state, saved]);
  return { state, formAction, ...form };
}

const err = (state: FormState, key: string) => state?.errors?.[key];
const invalid = (state: FormState, key: string) => ({
  "aria-invalid": Boolean(err(state, key)),
  "aria-describedby": err(state, key) ? `${key}-error` : undefined,
});

export function CompanyDetailsForm({
  org,
}: {
  org: {
    id: string;
    name: string;
    industry: string;
    country: string;
    defaultLocale: string;
  };
}) {
  const { state, formAction, formProps, dirty, cancel } =
    useSettingsForm(updateCompanyDetails);
  // Countries outside the list are stored as ZZ and shown as "Other".
  const country = COUNTRIES.some((c) => c.value === org.country)
    ? org.country
    : "OTHER";
  return (
    <form action={formAction} {...formProps} noValidate>
      <Panel>
        <PanelHeader>
          <PanelTitle>Company details</PanelTitle>
          <PanelDescription>
            How your workspace is named and set up.
          </PanelDescription>
        </PanelHeader>
        <input type="hidden" name="orgId" value={org.id} />
        {!state?.ok && state?.message && (
          <div className="px-6 pt-5">
            <FormMessage message={state.message} />
          </div>
        )}
        <PanelRows>
          <SettingRow
            label="Company name"
            htmlFor="name"
            error={err(state, "name")}
          >
            <Input
              id="name"
              name="name"
              defaultValue={org.name}
              autoComplete="organization"
              {...invalid(state, "name")}
            />
          </SettingRow>
          <SettingRow
            label="Industry"
            htmlFor="industry"
            error={err(state, "industry")}
          >
            <SelectControl
              id="industry"
              name="industry"
              defaultValue={org.industry}
              {...invalid(state, "industry")}
            >
              {INDUSTRIES.map((i) => (
                <option key={i.value} value={i.value}>
                  {i.label}
                </option>
              ))}
            </SelectControl>
          </SettingRow>
          <SettingRow
            label="Country"
            htmlFor="country"
            error={err(state, "country")}
          >
            <SelectControl id="country" name="country" defaultValue={country}>
              {COUNTRIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </SelectControl>
          </SettingRow>
          <SettingRow
            label="Default language"
            htmlFor="defaultLocale"
            description="Used for reports and emails until each person picks their own."
          >
            <SelectControl
              id="defaultLocale"
              name="defaultLocale"
              defaultValue={org.defaultLocale}
            >
              <option value="en">English</option>
              <option value="sw">Kiswahili</option>
            </SelectControl>
          </SettingRow>
        </PanelRows>
        <PanelFormFooter dirty={dirty} onCancel={cancel} />
      </Panel>
    </form>
  );
}

export function TeamProfileForm({
  org,
}: {
  org: {
    id: string;
    agentCount: number | null;
    qaAnalystCount: number | null;
    supervisorCount: number | null;
    expectedMonthlyCalls: number;
    callLanguages: string[];
    callSource: string | null;
    qaCoverage: string | null;
    primaryGoal: string | null;
    contactRole: string | null;
  };
}) {
  const { state, formAction, formProps, dirty, cancel } =
    useSettingsForm(updateTeamProfile);
  const band = VOLUME_BANDS.some(
    (b) => Number(b.value) === org.expectedMonthlyCalls,
  )
    ? String(org.expectedMonthlyCalls)
    : "5000";
  const count = (
    key: "agentCount" | "qaAnalystCount" | "supervisorCount",
    label: string,
    placeholder: string,
  ) => (
    <SettingRow label={label} htmlFor={key} error={err(state, key)}>
      <Input
        id={key}
        name={key}
        type="number"
        inputMode="numeric"
        min={0}
        placeholder={placeholder}
        defaultValue={org[key] ?? ""}
        className="max-w-40"
        {...invalid(state, key)}
      />
    </SettingRow>
  );
  return (
    <form action={formAction} {...formProps} noValidate>
      <Panel>
        <PanelHeader>
          <PanelTitle>Team and calls</PanelTitle>
          <PanelDescription>
            What you told us when you set up the workspace. It sizes dashboards
            and shapes your first scorecard.
          </PanelDescription>
        </PanelHeader>
        <input type="hidden" name="orgId" value={org.id} />
        {!state?.ok && state?.message && (
          <div className="px-6 pt-5">
            <FormMessage message={state.message} />
          </div>
        )}
        <PanelRows>
          {count("agentCount", "Agents taking calls", "e.g. 40")}
          {count("qaAnalystCount", "QA analysts", "e.g. 3")}
          {count("supervisorCount", "Supervisors and team leads", "Optional")}
          <SettingRow
            label="Recorded calls per month"
            htmlFor="expectedMonthlyCalls"
          >
            <SelectControl
              id="expectedMonthlyCalls"
              name="expectedMonthlyCalls"
              defaultValue={band}
            >
              {VOLUME_BANDS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </SelectControl>
          </SettingRow>
          <SettingRow
            label="Languages your callers use"
            description="Transcription listens for these, line by line."
            error={err(state, "callLanguages")}
          >
            <fieldset className="flex flex-wrap gap-x-5 gap-y-2.5">
              <legend className="sr-only">Languages your callers use</legend>
              {CALL_LANGUAGES.map((l) => (
                <label
                  key={l.value}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    name="callLanguages"
                    value={l.value}
                    defaultChecked={org.callLanguages.includes(l.value)}
                    className="accent-brand size-4"
                  />
                  {l.label}
                </label>
              ))}
            </fieldset>
          </SettingRow>
          <SettingRow
            label="Where recordings come from"
            htmlFor="callSource"
            error={err(state, "callSource")}
          >
            <SelectControl
              id="callSource"
              name="callSource"
              defaultValue={org.callSource ?? ""}
              {...invalid(state, "callSource")}
            >
              <option value="" disabled>
                Choose…
              </option>
              {CALL_SOURCES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </SelectControl>
          </SettingRow>
          <SettingRow
            label="Calls reviewed by hand before Coops"
            htmlFor="qaCoverage"
            error={err(state, "qaCoverage")}
          >
            <SelectControl
              id="qaCoverage"
              name="qaCoverage"
              defaultValue={org.qaCoverage ?? ""}
              {...invalid(state, "qaCoverage")}
            >
              <option value="" disabled>
                Choose…
              </option>
              {QA_COVERAGE.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </SelectControl>
          </SettingRow>
          <SettingRow
            label="What you want first"
            htmlFor="primaryGoal"
            error={err(state, "primaryGoal")}
          >
            <SelectControl
              id="primaryGoal"
              name="primaryGoal"
              defaultValue={org.primaryGoal ?? ""}
              {...invalid(state, "primaryGoal")}
            >
              <option value="" disabled>
                Choose…
              </option>
              {PRIMARY_GOALS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </SelectControl>
          </SettingRow>
          <SettingRow
            label="Your role"
            htmlFor="contactRole"
            description="Optional."
            error={err(state, "contactRole")}
          >
            <Input
              id="contactRole"
              name="contactRole"
              defaultValue={org.contactRole ?? ""}
              placeholder="e.g. Head of Customer Experience"
              autoComplete="organization-title"
            />
          </SettingRow>
        </PanelRows>
        <PanelFormFooter dirty={dirty} onCancel={cancel} />
      </Panel>
    </form>
  );
}

export function PrivacyForm({
  org,
}: {
  org: {
    id: string;
    allowedGoogleDomain: string;
    retentionDaysAudio: number | null;
    piiRedactionEnabled: boolean;
    dataResidency: string;
  };
}) {
  const { state, formAction, formProps, dirty, cancel } =
    useSettingsForm(updateOrganization);
  return (
    <form action={formAction} {...formProps} noValidate>
      <Panel>
        <PanelHeader>
          <PanelTitle>Data and privacy</PanelTitle>
          <PanelDescription>
            Who can join, and how call data is stored.
          </PanelDescription>
        </PanelHeader>
        <input type="hidden" name="orgId" value={org.id} />
        {!state?.ok && state?.message && (
          <div className="px-6 pt-5">
            <FormMessage message={state.message} />
          </div>
        )}
        <PanelRows>
          <SettingRow
            label="Restrict members to a domain"
            htmlFor="allowedGoogleDomain"
            description="Only email addresses at this domain can be invited. Leave empty to allow any."
            error={err(state, "allowedGoogleDomain")}
          >
            <Input
              id="allowedGoogleDomain"
              name="allowedGoogleDomain"
              placeholder="yourbank.co.tz"
              defaultValue={org.allowedGoogleDomain}
              {...invalid(state, "allowedGoogleDomain")}
            />
          </SettingRow>
          <SettingRow
            label="Delete call audio after"
            htmlFor="retentionDaysAudio"
            description="Scores and transcripts are kept. Leave empty to keep audio."
            error={err(state, "retentionDaysAudio")}
          >
            <div className="flex items-center gap-3">
              <Input
                id="retentionDaysAudio"
                name="retentionDaysAudio"
                type="number"
                inputMode="numeric"
                min={1}
                max={3650}
                placeholder="Keep"
                defaultValue={org.retentionDaysAudio ?? ""}
                className="max-w-32"
                {...invalid(state, "retentionDaysAudio")}
              />
              <span className="text-muted-foreground text-sm">days</span>
            </div>
          </SettingRow>
          <SettingRow
            label="Redact personal data in transcripts"
            htmlFor="piiRedactionEnabled"
            description="Card, phone and national ID numbers are masked before they are stored."
          >
            <Toggle
              name="piiRedactionEnabled"
              defaultChecked={org.piiRedactionEnabled}
            />
          </SettingRow>
          <SettingRow
            label="Data residency"
            htmlFor="dataResidency"
            description="Where recordings and transcripts are kept."
          >
            <SelectControl
              id="dataResidency"
              name="dataResidency"
              defaultValue={org.dataResidency}
            >
              <option value="eu-central">
                EU (Frankfurt), current hosting
              </option>
              <option value="af-south">Africa (Cape Town), planned</option>
              <option value="in-country-tz">
                In-country Tanzania, planned
              </option>
              <option value="in-country-ke">In-country Kenya, planned</option>
            </SelectControl>
          </SettingRow>
        </PanelRows>
        <PanelFormFooter dirty={dirty} onCancel={cancel} />
      </Panel>
    </form>
  );
}
