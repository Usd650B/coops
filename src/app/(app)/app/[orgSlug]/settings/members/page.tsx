import { createClient } from "@/lib/supabase/server";
import { getUser, requireOrg } from "@/lib/auth/session";
import { assignableRoles, can, ROLE_LABELS } from "@/lib/orgs/roles";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InviteForm } from "@/components/app/invite-form";
import { MemberRow, PendingInviteRow } from "./member-rows";

export default async function MembersPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  const me = await getUser();
  const supabase = await createClient();
  const manage = can(role, "members.manage");

  const [{ data: members }, { data: invites }] = await Promise.all([
    supabase
      .from("org_members")
      .select("user_id, role, created_at, profile:profiles(full_name, email, avatar_url)")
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

  type MemberWithProfile = {
    user_id: string;
    role: keyof typeof ROLE_LABELS;
    profile: { full_name: string | null; email: string; avatar_url: string | null } | null;
  };
  const rows = (members ?? []) as unknown as MemberWithProfile[];
  const roles = assignableRoles(role);

  return (
    <div className="grid gap-6">
      {manage && (
        <Card>
          <CardHeader>
            <CardTitle>Invite people</CardTitle>
            <CardDescription>
              {org.allowed_google_domain
                ? `Only @${org.allowed_google_domain} addresses can join this organization.`
                : "Invitees receive an email link that expires after 7 days."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InviteForm orgId={org.id} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>{rows.length} {rows.length === 1 ? "person" : "people"}</CardDescription>
        </CardHeader>
        <CardContent className="divide-y p-0">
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
        </CardContent>
      </Card>

      {manage && invites && invites.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Pending invitations</CardTitle>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {invites.map((inv) => (
              <PendingInviteRow key={inv.id} id={inv.id} email={inv.email} role={inv.role as keyof typeof ROLE_LABELS} expiresAt={inv.expires_at} />
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
