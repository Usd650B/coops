import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
} from "lucide-react";
import type { CriterionVerdict } from "@/lib/supabase/database.types";

/** How each verdict is shown. Shared by server and client components. */
export const VERDICT: Record<
  CriterionVerdict,
  { label: string; icon: typeof CircleCheck; className: string }
> = {
  met: { label: "Met", icon: CircleCheck, className: "text-pass" },
  partial: { label: "Partly met", icon: CircleMinus, className: "text-review" },
  not_met: { label: "Not met", icon: CircleX, className: "text-alert" },
  not_applicable: {
    label: "Not applicable",
    icon: CircleDashed,
    className: "text-muted-foreground",
  },
};
