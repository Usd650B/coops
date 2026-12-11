import Link from "next/link";
import { requireOrg } from "@/lib/auth/session";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { REVIEW_CONFIDENCE } from "@/lib/scorecards/definition";

export const metadata = { title: "How scores and rankings work" };

/** Plain-language methodology, kept in step with the scoring code it describes. */
export default async function HelpPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  await requireOrg(orgSlug);
  const href = (path: string) => `/app/${orgSlug}${path}`;
  const reviewPct = Math.round(REVIEW_CONFIDENCE * 100);

  return (
    <>
      <PageHeader
        title="How scores and rankings work"
        description="What Coops checks on every call, how the numbers are calculated and where people stay in control."
      />
      <PageBody>
        <div className="grid max-w-3xl gap-8 text-sm leading-6">
          <Section id="scorecard" title="Which scorecard applies">
            <p>
              Every call is scored with the{" "}
              <Link
                className="text-brand-ink underline-offset-2 hover:underline"
                href={href("/scorecards")}
              >
                QA scorecard
              </Link>{" "}
              that fits it best: a scorecard limited to the agent&apos;s
              department and the call type (inbound, outbound or a queue name)
              wins over a general one, and the organization&apos;s default
              scorecard is used when nothing more specific applies. Each edit
              is published as a new version, either for every call audited
              from then on or for calls made on or after a chosen date. A call
              that was already scored keeps the version it was scored with, so
              a later edit never changes a past result.
            </p>
          </Section>

          <Section id="criteria" title="How each criterion is judged">
            <p>
              The AI reads the call and judges each criterion only against the
              scorecard and the{" "}
              <Link
                className="text-brand-ink underline-offset-2 hover:underline"
                href={href("/documents")}
              >
                reference documents
              </Link>{" "}
              your team uploaded. It adds no requirements of its own. Each
              criterion gets one result:
            </p>
            <ul className="grid gap-1.5">
              <Li term="Pass">
                the agent did what the criterion requires. Full points.
              </Li>
              <Li term="Partial">
                only on scale criteria: part of it was done. The points awarded
                never exceed the criterion&apos;s maximum.
              </Li>
              <Li term="Fail">
                the agent left it out or did it differently. No points.
              </Li>
              <Li term="N/A">
                only where the criterion allows it: the situation never came up.
                The criterion is left out of the maximum, so it neither helps
                nor hurts.
              </Li>
            </ul>
            <p>
              The QA score is the points earned divided by the points available,
              as a percentage. Every result comes with a short reason and a link
              to the moment in the recording it refers to. When the AI is less
              than {reviewPct}% sure of a result, the call is sent to a person
              to check.
            </p>
          </Section>

          <Section id="critical" title="Critical failures and passing">
            <p>
              A criterion marked critical must be passed. Missing one fails the
              call. Each scorecard states what else happens: either the score is
              set to 0, or the score the agent earned is kept. The earned score
              is always stored and shown next to the result, so the rule is
              never applied silently.
            </p>
            <p>
              A call passes when its score reaches the scorecard&apos;s pass
              threshold, no critical criterion was missed and no compliance rule
              set to fail the call was breached.
            </p>
          </Section>

          <Section id="compliance" title="Compliance rules">
            <p>
              <Link
                className="text-brand-ink underline-offset-2 hover:underline"
                href={href("/compliance")}
              >
                Compliance rules
              </Link>{" "}
              are checked separately from the scorecard. Each rule on each call
              is marked Passed, Failed, Not applicable or Unclear. Unclear is
              used when the recording does not show enough to decide: the AI
              never guesses a pass or a fail.
            </p>
            <ul className="grid gap-1.5">
              <Li term="Score">a rule never changes the QA score.</Li>
              <Li term="Failing the call">
                a rule can be set to fail the call when it is breached.
              </Li>
              <Li term="Review">
                failed and unclear findings are opened for a reviewer, who
                confirms or disputes them. A disputed finding no longer fails
                the call.
              </Li>
              <Li term="Alerts">
                critical and high-severity failures raise an alert.
              </Li>
            </ul>
          </Section>

          <Section id="review" title="Human review">
            <p>
              Reviewers can open any AI evaluation, listen to the recording,
              change a result with a written reason, and confirm or dispute
              compliance findings. The original AI evaluation is never
              overwritten: each review is saved as a new evaluation with the
              reviewer&apos;s name and the time, and every change is kept in the
              audit history. Agents can dispute a result on their own calls; a
              reviewer upholds or rejects the dispute.
            </p>
          </Section>

          <Section id="privacy" title="Transcripts stay private">
            <p>
              Coops transcribes calls to score them, but transcripts are never
              shown in the application. Results and findings link to the moment
              in the recording instead.
            </p>
          </Section>
        </div>
      </PageBody>
    </>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="grid scroll-mt-20 gap-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Li({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[7.5rem_1fr] gap-3">
      <span className="font-medium">{term}</span>
      <span className="text-muted-foreground">{children}</span>
    </li>
  );
}
