import Link from "next/link";
import { ClipboardList, Headphones, UserPlus } from "lucide-react";
import { requireOrg, getProfile } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const [{ organization: org, role }, profile] = await Promise.all([
    requireOrg(orgSlug),
    getProfile(),
  ]);
  const firstName = profile?.full_name?.split(" ")[0];
  const supabase = await createClient();
  const [{ count: callCount }, { count: transcribedCount }] = await Promise.all(
    [
      supabase
        .from("calls")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org.id)
        .neq("status", "uploading"),
      supabase
        .from("calls")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org.id)
        .in("status", ["transcribed", "scored", "needs_review"]),
    ],
  );
  const summary = callCount
    ? `${callCount.toLocaleString("en")} call${callCount === 1 ? "" : "s"} uploaded · ${(transcribedCount ?? 0).toLocaleString("en")} transcribed`
    : "No calls uploaded yet";

  const steps = [
    {
      icon: UserPlus,
      title: "Invite your QA team",
      body: "Add QA leads, supervisors and agents. Agents only ever see their own calls.",
      href: `/app/${org.slug}/settings/members`,
      cta: "Invite teammates",
      show: can(role, "members.manage"),
    },
    {
      icon: ClipboardList,
      title: "Set up your scorecard",
      body: "Start from the customer-service template or build your own criteria. Every audited call is graded against it.",
      href: `/app/${org.slug}/settings/scorecards`,
      cta: "Set up scorecard",
      show: can(role, "scorecards.manage"),
    },
    {
      icon: Headphones,
      title: "Upload your first calls",
      body: "Drop in recordings (mp3, wav, m4a, ogg, opus) or a ZIP. Your first 50 scored calls are free.",
      href: `/app/${org.slug}/calls/upload`,
      cta: "Upload calls",
      show: can(role, "calls.upload"),
    },
  ].filter((s) => s.show);

  return (
    <>
      <PageHeader
        title={firstName ? `Habari, ${firstName}` : "Dashboard"}
        description={`${org.name} · ${summary}`}
      />
      <PageBody className="grid gap-8">
        {steps.length > 0 ? (
          <section aria-labelledby="getting-started" className="grid gap-4">
            <h2
              id="getting-started"
              className="text-muted-foreground text-sm font-medium"
            >
              Get started
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {steps.map((s, i) => (
                <Card key={s.title}>
                  <CardHeader>
                    <span className="text-muted-foreground font-mono text-xs">
                      0{i + 1}
                    </span>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <s.icon className="size-4" aria-hidden="true" /> {s.title}
                    </CardTitle>
                    <CardDescription>{s.body}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button asChild variant="outline" size="sm">
                      <Link href={s.href}>{s.cta}</Link>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        ) : (
          <p className="text-muted-foreground">
            Scores will appear here once your team uploads calls.
          </p>
        )}
      </PageBody>
    </>
  );
}
