import { createClient } from "@/lib/supabase/server";
import { getProfile, getUser } from "@/lib/auth/session";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChangePasswordForm } from "./change-password-form";
import { ProfileForm } from "./profile-form";

export default async function AccountPage() {
  const [user, profile] = await Promise.all([getUser(), getProfile()]);
  const supabase = await createClient();
  const { data: signIns } = await supabase
    .from("audit_logs")
    .select("id, action, ip, user_agent, metadata, created_at")
    .eq("actor_id", user!.id)
    .is("org_id", null)
    .like("action", "auth.%")
    .order("created_at", { ascending: false })
    .limit(8);

  const hasPassword = user?.identities?.some((i) => i.provider === "email") ?? false;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>{profile?.email}</CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileForm fullName={profile?.full_name ?? ""} locale={profile?.locale ?? "en"} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
          <CardDescription>
            {hasPassword ? "Changing your password signs you out on other devices." : "You sign in with Google. Use “Forgot password” on the login page to add a password."}
          </CardDescription>
        </CardHeader>
        {hasPassword && (
          <CardContent>
            <ChangePasswordForm />
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent sign-in activity</CardTitle>
          <CardDescription>If something looks unfamiliar, change your password.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y text-sm">
            {(signIns ?? []).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-2.5">
                <span className="w-44 font-mono text-xs">{new Date(e.created_at).toLocaleString("en-GB")}</span>
                <span className="flex-1">{e.action.replace("auth.", "").replaceAll("_", " ")}</span>
                <span className="text-muted-foreground font-mono text-xs">{e.ip ?? "—"}</span>
              </li>
            ))}
            {(!signIns || signIns.length === 0) && <li className="text-muted-foreground px-6 py-4">No activity yet.</li>}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
