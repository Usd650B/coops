import Link from "next/link";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { Panel, PanelContent, PanelDescription, PanelHeader, PanelTitle, SettingsHeader } from "@/components/app/settings-panel";
import { AuditPolicyForm, type PolicyValues } from "./audit-policy-form";
import type { AuditPeriod } from "@/lib/supabase/database.types";

export const metadata = { title: "Audit limits" };

const PERIOD_WORD: Record<AuditPeriod, string> = {
  day: "today",
  week: "this week",
  month: "this month",
};

export default async function AuditLimitsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  const canEdit = can(role, "org.manage");
  const supabase = await createClient();

  const { data: policy } = await supabase
    .from("audit_policies")
    .select("*")
    .eq("org_id", org.id)
    .maybeSingle();
  const period: AuditPeriod = policy?.cap_period ?? "month";
  const [{ data: used }, { data: start }] = await Promise.all([
    supabase.rpc("audit_usage", { p_org: org.id, p_period: period }),
    supabase.rpc("audit_period_start", { p_org: org.id, p_period: period }),
  ]);
  const { count: skipped } = start
    ? await supabase
        .from("calls")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org.id)
        .eq("status", "not_sampled")
        .gte("created_at", start)
    : { count: 0 };

  const initial: PolicyValues = {
    mode: policy?.mode ?? "all",
    samplePercent: policy?.sample_percent?.toString() ?? "",
    capCount: policy?.cap_count?.toString() ?? "",
    capPeriod: period,
    agentMinimum: policy?.agent_minimum?.toString() ?? "",
    agentMinimumPeriod: policy?.agent_minimum_period ?? "week",
    minDurationSeconds: policy?.min_duration_seconds
      ? String(policy.min_duration_seconds)
      : "",
    applyToUploads: policy?.apply_to_uploads ?? false,
  };
  const cap = policy?.mode === "sample" ? policy.cap_count : null;
  const pct =
    cap && used != null ? Math.min(100, Math.round((used / cap) * 100)) : null;

  return (
    <>
      <SettingsHeader title="Audit limits" description="How many calls are scored each month, and what happens at the limit." />
    <div className="grid gap-6">
      <Panel>
        <PanelHeader>
          <PanelTitle>Usage {PERIOD_WORD[period]}</PanelTitle>
          <PanelDescription>
            Periods follow your organization&apos;s local time. Weeks start on
            Monday.
          </PanelDescription>
        </PanelHeader>
        <PanelContent className="grid gap-3">
          <p className="text-2xl font-semibold tabular-nums">
            {(used ?? 0).toLocaleString("en")}
            {cap ? (
              <span className="text-muted-foreground text-base font-normal">
                {" "}
                / {cap.toLocaleString("en")} audited
              </span>
            ) : (
              <span className="text-muted-foreground text-base font-normal">
                {" "}
                audited
              </span>
            )}
          </p>
          {pct !== null && (
            <div
              className="bg-muted h-2 overflow-hidden rounded-full"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Share of the audit limit used"
            >
              <div
                className={
                  pct >= 100 ? "bg-review h-full" : "bg-brand-ink h-full"
                }
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
          <p className="text-muted-foreground text-sm">
            {(skipped ?? 0).toLocaleString("en")} not audited{" "}
            {PERIOD_WORD[period]}.{" "}
            {skipped ? (
              <Link
                href={`/app/${org.slug}/calls?status=waiting`}
                className="underline"
              >
                See them
              </Link>
            ) : null}
          </p>
        </PanelContent>
      </Panel>

      <Panel>
        <PanelHeader>
          <PanelTitle>Audit limits</PanelTitle>
          <PanelDescription>
            Decide how many calls Coops transcribes and scores. Calls from your{" "}
            {can(role, "integrations.manage") ? (
              <Link
                href={`/app/${org.slug}/settings/connections`}
                className="underline"
              >
                phone system
              </Link>
            ) : (
              "phone system"
            )}{" "}
            and the API follow these limits; changes apply to calls arriving
            from now on.
          </PanelDescription>
        </PanelHeader>
        <PanelContent>
          {canEdit ? (
            <AuditPolicyForm orgId={org.id} initial={initial} />
          ) : (
            <p className="text-muted-foreground text-sm">
              {initial.mode === "all"
                ? "Every call is audited."
                : [
                    initial.capCount &&
                      `At most ${Number(initial.capCount).toLocaleString("en")} calls per ${period}`,
                    initial.samplePercent &&
                      `${initial.samplePercent}% of calls`,
                  ]
                    .filter(Boolean)
                    .join(", ") + "."}{" "}
              Only owners and admins can change this.
            </p>
          )}
        </PanelContent>
      </Panel>
    </div>
    </>
  );
}
