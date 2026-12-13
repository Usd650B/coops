import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { CONNECTOR_LABELS, type ConnectorKind } from "@/lib/connectors";
import { Panel, PanelContent, PanelDescription, PanelHeader, PanelTitle, SettingsHeader } from "@/components/app/settings-panel";
import { AgentForm, AgentRow } from "./agent-forms";
import { AgentImport } from "./agent-import";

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
  const [{ data: agents }, { data: members }, { data: conns }] =
    await Promise.all([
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
      // Names only; the credentials never leave the server.
      createAdminClient()
        .from("phone_connections")
        .select("id, kind, name")
        .eq("org_id", org.id)
        .order("created_at"),
    ]);
  const connections = (conns ?? []).map((c) => ({
    id: c.id,
    label:
      (conns?.length ?? 0) > 1
        ? `${c.name} (${CONNECTOR_LABELS[c.kind as ConnectorKind]})`
        : CONNECTOR_LABELS[c.kind as ConnectorKind],
  }));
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
  const memberEmails = (
    (members ?? []) as unknown as {
      user_id: string;
      profile: { email: string } | null;
    }[]
  )
    .filter((m) => m.profile?.email)
    .map((m) => ({ id: m.user_id, email: m.profile!.email }));

  return (
    <>
      <SettingsHeader title="Agents" description="The people whose calls are scored. Import them from a spreadsheet or add them one by one." />
    <div className="grid gap-6">
      <Panel>
        <PanelHeader>
          <PanelTitle>Import agents</PanelTitle>
          <PanelDescription>
            Add your whole team at once from a spreadsheet, or straight from
            your phone system.
          </PanelDescription>
        </PanelHeader>
        <PanelContent>
          <AgentImport
            orgId={org.id}
            existing={agents ?? []}
            members={memberEmails}
            connections={connections}
          />
        </PanelContent>
      </Panel>

      <Panel>
        <PanelHeader>
          <PanelTitle>Add one agent</PanelTitle>
          <PanelDescription>
            Calls are assigned to an agent when their ID appears in the file
            name (for example <code>20261201_AG102.wav</code>), or when the file
            name matches their pattern. Link an agent to a Coops login so they
            can see their own calls.
          </PanelDescription>
        </PanelHeader>
        <PanelContent>
          <AgentForm orgId={org.id} people={people} />
        </PanelContent>
      </Panel>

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
    </>
  );
}
