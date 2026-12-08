import { setOnboardingStep } from "@/app/(app)/org-actions";
import { Button } from "@/components/ui/button";

export function SkipStep({
  orgId,
  step,
  next,
  label = "Skip for now",
}: {
  orgId: string;
  step: "invite" | "scorecard" | "calls" | "done";
  next: string;
  label?: string;
}) {
  const action = setOnboardingStep.bind(null, orgId, step, next);
  return (
    <form action={action} className="flex justify-end">
      <Button type="submit" variant="ghost">
        {label} →
      </Button>
    </form>
  );
}
