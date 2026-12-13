import { createClient } from "@/lib/supabase/server";
import { getUser, requireOrg } from "@/lib/auth/session";
import { assignableRoles, can, ROLE_LABELS } from "@/lib/orgs/roles";
import { Panel, PanelContent, PanelDescription, PanelHeader, PanelTitle, SettingsHeader } from "@/components/app/settings-panel";
import { InviteForm } from "@/components/app/invite-form";
import { MemberRow, PendingInviteRow } from "./member-rows";

export const metadata = { title: "Team members" };

export default async function MembersPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  const me = await getUser();
  const supabase = await createClient();
  const manage = can(role, "members.manage");

  const [{ data: members }, { data: invites }] = await Promise.all([
    supabase
      .from("org_members")
      .select("user_id, role, created_at")
      .eq("org_id", org.id)
      .order("created_at"),
    manage
      ? supabase
          .from("invitations")
          .select("id, email, role, expires_at, created_at")
          .eq("org_id", org.id)
          .is("accepted_at", null)
          .is("revoked_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role: string; expires_at: string }[] }),
  ]);

  // Members point at auth users, not profiles, so profiles are read separately (RLS lets
  // members see the profiles of people they share a workspace with).
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: people } = ids.length
    ? await supabase.from("profiles").select("id, full_name, email, avatar_url").in("id", ids)
    : { data: [] };
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  const rows = (members ?? []).map((m) => ({
    user_id: m.user_id,
    role: m.role as keyof typeof ROLE_LABELS,
    profile: byId.get(m.user_id) ?? null,
  }));
  const roles = assignableRoles(role);

  return (
    <>
      <SettingsHeader title="Team members" description="People who can sign in to this workspace, and invitations waiting to be accepted." />
    <div className="grid gap-6">
      {manage && (
        <Panel>
          <PanelHeader>
            <PanelTitle>Invite people</PanelTitle>
            <PanelDescription>
              {org.allowed_google_domain
                ? `Only @${org.allowed_google_domain} addresses can join this organization.`
                : "Invitees receive an email link that expires after 7 days."}
            </PanelDescription>
          </PanelHeader>
          <PanelContent>
            <InviteForm orgId={org.id} />
          </PanelContent>
        </Panel>
      )}

      <Panel>
        <PanelHeader>
          <PanelTitle>Members</PanelTitle>
          <PanelDescription>{rows.length} {rows.length === 1 ? "person" : "people"}</PanelDescription>
        </PanelHeader>
        <PanelContent className="divide-y p-0">
          {rows.map((m) => (
            <MemberRow
              key={m.user_id}
              orgId={org.id}
              userId={m.user_id}
              name={m.profile?.full_name ?? null}
              email={m.profile?.email ?? ""}
              avatarUrl={m.profile?.avatar_url ?? null}
              role={m.role}
              isMe={m.user_id === me?.id}
              assignable={manage && (m.role !== "owner" || role === "owner") ? roles : []}
            />
          ))}
        </PanelContent>
      </Panel>

      {manage && invites && invites.length > 0 && (
        <Panel>
          <PanelHeader>
            <PanelTitle>Pending invitations</PanelTitle>
          </PanelHeader>
          <PanelContent className="divide-y p-0">
            {invites.map((inv) => (
              <PendingInviteRow key={inv.id} id={inv.id} email={inv.email} role={inv.role as keyof typeof ROLE_LABELS} expiresAt={inv.expires_at} />
            ))}
          </PanelContent>
        </Panel>
      )}
    </div>
    </>
  );
}
