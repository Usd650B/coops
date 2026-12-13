import { requireSuperAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import {
  callSourceLabel,
  COUNTRIES,
  industryLabel,
  languageLabels,
  primaryGoalLabel,
  qaCoverageLabel,
  VOLUME_BANDS,
} from "@/lib/validation/org";

export const metadata = { title: "Workspaces" };

const DAY = 86_400_000;
const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const countryName = (c: string) =>
  COUNTRIES.find((x) => x.value === c)?.label ?? c;
const volumeLabel = (n: number) =>
  VOLUME_BANDS.find((b) => Number(b.value) === n)?.label ??
  `${n.toLocaleString("en-GB")} a month`;

/** Every customer workspace with what its creator told us during onboarding. */
export default async function AdminWorkspacesPage() {
  await requireSuperAdmin();
  const db = createAdminClient();
  const [{ data: orgs, error }, { data: members }] = await Promise.all([
    db
      .from("organizations")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300),
    db.from("org_members").select("org_id, user_id, role"),
  ]);
  const ownerIds = [
    ...new Set(
      (members ?? []).filter((m) => m.role === "owner").map((m) => m.user_id),
    ),
  ];
  const { data: people } = ownerIds.length
    ? await db
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ownerIds)
    : { data: [] };
  const person = new Map((people ?? []).map((p) => [p.id, p]));
  const memberCount = new Map<string, number>();
  const owner = new Map<string, string>();
  for (const m of members ?? []) {
    memberCount.set(m.org_id, (memberCount.get(m.org_id) ?? 0) + 1);
    if (m.role === "owner" && !owner.has(m.org_id))
      owner.set(m.org_id, m.user_id);
  }

  const list = orgs ?? [];
  const now = Date.now();
  const thisWeek = list.filter(
    (o) => now - new Date(o.created_at).getTime() < 7 * DAY,
  ).length;
  const onboarded = list.filter((o) => o.onboarded_at).length;
  const agents = list.reduce((n, o) => n + (o.agent_count ?? 0), 0);

  return (
    <div className="grid gap-8">
      <div className="grid gap-1">
        <h1 className="font-serif text-[2rem] leading-tight tracking-[-0.035em]">
          Workspaces
        </h1>
        <p className="text-muted-foreground text-sm">
          Every customer workspace, newest first, with the answers its creator
          gave while setting it up.
        </p>
      </div>
      {error && <p className="text-alert text-sm">{error.message}</p>}

      <dl className="bg-card grid grid-cols-2 overflow-hidden rounded-xl border sm:grid-cols-4">
        {[
          ["Workspaces", list.length],
          ["New in the last 7 days", thisWeek],
          ["Finished onboarding", onboarded],
          ["Agents they reported", agents],
        ].map(([label, value]) => (
          <div
            key={label}
            className="border-r border-b px-5 py-4 last:border-r-0 sm:border-b-0"
          >
            <dt className="text-muted-foreground text-sm">{label}</dt>
            <dd className="mt-1 font-serif text-[2rem] leading-none tracking-[-0.04em] tabular-nums">
              {Number(value).toLocaleString("en-GB")}
            </dd>
          </div>
        ))}
      </dl>

      {list.length === 0 ? (
        <p className="text-muted-foreground text-sm">No workspaces yet.</p>
      ) : (
        <ul className="grid gap-3">
          {list.map((o) => {
            const ownerProfile = person.get(owner.get(o.id) ?? "");
            const facts: [string, string | null][] = [
              ["Industry", industryLabel(o.industry)],
              ["Country", countryName(o.country)],
              ["Agents", o.agent_count?.toLocaleString("en-GB") ?? null],
              [
                "QA analysts",
                o.qa_analyst_count?.toLocaleString("en-GB") ?? null,
              ],
              [
                "Supervisors",
                o.supervisor_count?.toLocaleString("en-GB") ?? null,
              ],
              ["Calls", volumeLabel(o.expected_monthly_calls)],
              [
                "Languages",
                languageLabels(o.call_languages).join(", ") || null,
              ],
              ["Recordings", callSourceLabel(o.call_source)],
              ["Reviewed by hand", qaCoverageLabel(o.qa_coverage)],
              ["Wants first", primaryGoalLabel(o.primary_goal)],
            ];
            return (
              <li
                key={o.id}
                className="bg-card grid gap-4 rounded-xl border p-5"
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-base font-medium">{o.name}</span>
                  {o.onboarded_at ? (
                    <Badge variant="outline">Onboarded</Badge>
                  ) : (
                    <Badge variant="secondary">No onboarding answers</Badge>
                  )}
                  <span className="text-muted-foreground ml-auto text-sm">
                    Created {dateFmt.format(new Date(o.created_at))}
                  </span>
                </div>
                <p className="text-muted-foreground text-sm">
                  {ownerProfile ? (
                    <>
                      Owner {ownerProfile.full_name || ownerProfile.email}
                      {o.contact_role ? `, ${o.contact_role}` : ""}
                      {" — "}
                      <a
                        className="text-brand-ink underline-offset-2 hover:underline"
                        href={`mailto:${ownerProfile.email}`}
                      >
                        {ownerProfile.email}
                      </a>
                    </>
                  ) : (
                    "No owner found"
                  )}
                  {`. ${memberCount.get(o.id) ?? 0} ${memberCount.get(o.id) === 1 ? "member" : "members"}.`}
                </p>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t pt-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
                  {facts.map(([label, value]) => (
                    <div key={label} className="grid gap-0.5">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className={value ? "" : "text-muted-foreground"}>
                        {value ?? "Not given"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
