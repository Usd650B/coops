import { createClient } from "@/lib/supabase/server";
import { getProfile, getUser } from "@/lib/auth/session";
import {
  Panel,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  SettingsHeader,
} from "@/components/app/settings-panel";
import { ChangePasswordForm } from "./change-password-form";
import { ProfileForm } from "./profile-form";

export const metadata = { title: "Your account" };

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

  const hasPassword =
    user?.identities?.some((i) => i.provider === "email") ?? false;

  return (
    <>
      <SettingsHeader
        title="Your account"
        description="Your profile, password and recent sign-ins. These apply in every workspace you belong to."
      />
      <div className="grid gap-8">
        <ProfileForm
          fullName={profile?.full_name ?? ""}
          email={profile?.email ?? user?.email ?? ""}
          locale={profile?.locale ?? "en"}
        />

        {hasPassword ? (
          <ChangePasswordForm />
        ) : (
          <Panel>
            <PanelHeader>
              <PanelTitle>Password</PanelTitle>
              <PanelDescription>
                You sign in with Google. To add a password, use &ldquo;Forgot
                password&rdquo; on the login page.
              </PanelDescription>
            </PanelHeader>
          </Panel>
        )}

        <Panel>
          <PanelHeader>
            <PanelTitle>Recent sign-in activity</PanelTitle>
            <PanelDescription>
              If something looks unfamiliar, change your password.
            </PanelDescription>
          </PanelHeader>
          <ul className="divide-y text-sm">
            {(signIns ?? []).map((e) => (
              <li
                key={e.id}
                className="grid gap-1 px-6 py-3 sm:grid-cols-[12rem_1fr_auto] sm:items-center sm:gap-4"
              >
                <span className="text-muted-foreground font-mono text-xs">
                  {new Date(e.created_at).toLocaleString("en-GB")}
                </span>
                <span className="first-letter:uppercase">
                  {e.action.replace("auth.", "").replaceAll("_", " ")}
                </span>
                <span className="text-muted-foreground font-mono text-xs">
                  {e.ip ?? "No address"}
                </span>
              </li>
            ))}
            {(!signIns || signIns.length === 0) && (
              <li className="text-muted-foreground px-6 py-4">
                No sign-ins recorded yet.
              </li>
            )}
          </ul>
        </Panel>
      </div>
    </>
  );
}
