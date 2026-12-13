import { cookies } from "next/headers";
import { requireOrg } from "@/lib/auth/session";
import { SETTINGS_MENU_COOKIE } from "@/lib/app/settings-menu";
import { SettingsMenu, SettingsTabs } from "./settings-nav";

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const [{ organization: org, role }, jar] = await Promise.all([
    requireOrg(orgSlug),
    cookies(),
  ]);
  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)]">
      <SettingsMenu
        slug={org.slug}
        role={role}
        defaultOpen={jar.get(SETTINGS_MENU_COOKIE)?.value !== "closed"}
      />
      <div className="min-w-0 flex-1 px-4 pt-0 pb-16 sm:px-8 lg:pt-10">
        <div className="mx-auto max-w-[920px]">
          <SettingsTabs slug={org.slug} role={role} />
          {children}
        </div>
      </div>
    </div>
  );
}
