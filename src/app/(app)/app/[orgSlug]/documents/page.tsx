import { redirect } from "next/navigation";

/** Reference documents live on the Scorecard & SOPs page now. */
export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  redirect(`/app/${orgSlug}/scorecards#documents`);
}
