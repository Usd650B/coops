import Link from "next/link";
import { notFound } from "next/navigation";
import { Scale } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { orgPeople } from "@/lib/reviews/people";
import { NewSession, type PickableCall } from "./new-session";

export const metadata = { title: "Calibration" };

const dayFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Africa/Nairobi",
});

export default async function CalibrationPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "reviews.score")) notFound();
  const user = await requireUser();
  const manager = can(role, "scorecards.manage");
  const supabase = await createClient();
  const admin = createAdminClient();

  const { data: sessions } = await supabase
    .from("calibration_sessions")
    .select("*")
    .eq("org_id", org.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const ids = (sessions ?? []).map((s) => s.id);
  // An empty id list simply matches nothing.
  const [{ data: links }, { data: parts }, { data: mine }, { data: allScores }] =
    await Promise.all([
        supabase.from("calibration_calls").select("session_id").in("session_id", ids),
        supabase
          .from("calibration_participants")
          .select("session_id, user_id")
          .in("session_id", ids),
        // The user's own calibration scores (RLS shows each reviewer only theirs).
        supabase
          .from("evaluations")
          .select("calibration_session_id")
          .eq("kind", "calibration")
          .eq("evaluator_id", user.id)
          .in("calibration_session_id", ids),
      admin
        .from("evaluations")
        .select("calibration_session_id")
        .eq("kind", "calibration")
        .in("calibration_session_id", ids),
    ]);
  const countBy = <T,>(rows: T[] | null, key: (r: T) => string | null) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) {
      const k = key(r);
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  const callCount = countBy(links, (r) => r.session_id);
  const peopleCount = countBy(parts, (r) => r.session_id);
  const mineCount = countBy(mine, (r) => r.calibration_session_id);
  const scoreCount = countBy(allScores, (r) => r.calibration_session_id);
  const mySessions = new Set(
    (parts ?? []).filter((p) => p.user_id === user.id).map((p) => p.session_id),
  );
  const visible = (sessions ?? []).filter((s) => manager || mySessions.has(s.id));

  let pickable: PickableCall[] = [];
  let reviewers: { id: string; name: string }[] = [];
  if (manager) {
    const [{ data: calls }, people] = await Promise.all([
      supabase
        .from("calls")
        .select("id, original_filename, agent_id, occurred_at, created_at")
        .eq("org_id", org.id)
        .not("final_evaluation_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(150),
      orgPeople(org.id, "reviews.score"),
    ]);
    const agentIds = [
      ...new Set((calls ?? []).flatMap((c) => (c.agent_id ? [c.agent_id] : []))),
    ];
    const { data: agents } = agentIds.length
      ? await supabase.from("agents").select("id, display_name").in("id", agentIds)
      : { data: [] };
    const agentById = new Map((agents ?? []).map((a) => [a.id, a.display_name]));
    pickable = (calls ?? []).map((c) => ({
      id: c.id,
      name: c.original_filename,
      agent: c.agent_id ? (agentById.get(c.agent_id) ?? null) : null,
      when: dayFmt.format(new Date(c.occurred_at ?? c.created_at)),
    }));
    reviewers = people.map((p) => ({ id: p.id, name: p.name }));
  }

  return (
    <>
      <PageHeader
        title="Calibration"
        description="Reviewers score the same calls without seeing each other's scores or the AI's, then compare. It shows where your scorecard is read differently."
      />
      <PageBody className="grid gap-6">
        {manager && (
          <div>
            <NewSession
              orgId={org.id}
              orgSlug={org.slug}
              calls={pickable}
              reviewers={reviewers}
              meId={user.id}
            />
          </div>
        )}
        {visible.length === 0 ? (
          <EmptyState
            icon={Scale}
            title="No calibration sessions yet"
            description={
              manager
                ? "Start one: pick a few scored calls and at least two reviewers."
                : "When a QA lead adds you to a session, it appears here."
            }
          />
        ) : (
          <ul className="bg-card divide-y rounded-xl border">
            {visible.map((s) => {
              const calls = callCount.get(s.id) ?? 0;
              const people = peopleCount.get(s.id) ?? 0;
              const done = mineCount.get(s.id) ?? 0;
              const total = calls * people;
              const scored = scoreCount.get(s.id) ?? 0;
              return (
                <li key={s.id}>
                  <Link
                    href={`/app/${org.slug}/calibration/${s.id}`}
                    className="hover:bg-muted/40 flex flex-wrap items-center gap-3 px-4 py-3"
                  >
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <p className="font-medium">{s.name}</p>
                      <p className="text-muted-foreground text-xs">
                        {calls} call{calls === 1 ? "" : "s"} · {people} reviewer
                        {people === 1 ? "" : "s"} ·
                        started {dayFmt.format(new Date(s.created_at))}
                        {s.due_at && s.status === "open"
                          ? ` · score by ${dayFmt.format(new Date(s.due_at))}`
                          : ""}
                      </p>
                    </div>
                    {mySessions.has(s.id) && s.status === "open" && (
                      <span className="text-muted-foreground text-xs tabular-nums">
                        You: {done}/{calls}
                      </span>
                    )}
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {total ? Math.round((scored / total) * 100) : 0}% scored
                    </span>
                    <Badge variant={s.status === "open" ? "secondary" : "outline"}>
                      {s.status === "open" ? "Open" : "Results ready"}
                    </Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </PageBody>
    </>
  );
}
