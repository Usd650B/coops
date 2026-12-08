import { redirect } from "next/navigation";

export default async function SettingsIndex({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  redirect(`/app/${orgSlug}/settings/members`);
}
