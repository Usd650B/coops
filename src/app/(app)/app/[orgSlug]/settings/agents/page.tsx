import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AgentForm, AgentRow } from "./agent-forms";

export const metadata = { title: "Agents" };

export default async function AgentsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "agents.manage")) notFound();

  const supabase = await createClient();
  const [{ data: agents }, { data: members }] = await Promise.all([
    supabase
      .from("agents")
      .select("*")
      .eq("org_id", org.id)
      .order("archived")
      .order("display_name"),
    supabase
      .from("org_members")
      .select("user_id, role, profile:profiles(full_name, email)")
      .eq("org_id", org.id),
  ]);
  const people = (
    (members ?? []) as unknown as {
      user_id: string;
      role: string;
      profile: { full_name: string | null; email: string } | null;
    }[]
  ).map((m) => ({
    id: m.user_id,
    label: m.profile?.full_name
      ? `${m.profile.full_name} (${m.profile.email})`
      : (m.profile?.email ?? m.user_id),
    role: m.role,
  }));

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Add an agent</CardTitle>
          <CardDescription>
            Calls are assigned to an agent when their ID appears in the file
            name (for example <code>20261201_AG102.wav</code>), or when the file
            name matches their pattern. Link an agent to a Coops login so they
            can see their own calls.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AgentForm orgId={org.id} people={people} />
        </CardContent>
      </Card>

      <section aria-labelledby="agents-heading" className="grid gap-3">
        <h2 id="agents-heading" className="font-medium">
          Agents{" "}
          <span className="text-muted-foreground font-normal">
            ({agents?.length ?? 0})
          </span>
        </h2>
        {agents?.length ? (
          <ul className="bg-card divide-y rounded-xl border">
            {agents.map((a) => (
              <AgentRow key={a.id} orgId={org.id} agent={a} people={people} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            No agents yet. Calls will arrive unassigned until you add some.
          </p>
        )}
      </section>
    </div>
  );
}
