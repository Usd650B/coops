import { redirect } from "next/navigation";

/** Scorecards moved to their own page; old links still work. */
export default async function OldScorecardPage({
  params,
}: {
  params: Promise<{ orgSlug: string; scorecardId: string }>;
}) {
  const { orgSlug, scorecardId } = await params;
  redirect(`/app/${orgSlug}/scorecards/${scorecardId}`);
}
