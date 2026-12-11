import {
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Clock,
  Loader2,
  UploadCloud,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CallStatus } from "@/lib/supabase/database.types";

const STATUS: Record<
  CallStatus,
  {
    label: string;
    className: string;
    icon: React.ComponentType<{ className?: string }>;
    spin?: boolean;
  }
> = {
  uploading: {
    label: "Uploading",
    className: "bg-muted text-muted-foreground",
    icon: UploadCloud,
  },
  not_sampled: {
    label: "Not audited",
    className: "bg-muted text-muted-foreground",
    icon: CircleDashed,
  },
  queued: {
    label: "Queued",
    className: "bg-muted text-muted-foreground",
    icon: Clock,
  },
  transcribing: {
    label: "Preparing",
    className: "bg-accent text-accent-foreground",
    icon: Loader2,
    spin: true,
  },
  transcribed: {
    label: "Prepared",
    className: "bg-pass-soft text-pass",
    icon: CheckCircle2,
  },
  grading: {
    label: "Scoring",
    className: "bg-accent text-accent-foreground",
    icon: Loader2,
    spin: true,
  },
  scored: {
    label: "Scored",
    className: "bg-pass-soft text-pass",
    icon: CheckCircle2,
  },
  needs_review: {
    label: "Needs review",
    className: "bg-review-soft text-review",
    icon: CircleAlert,
  },
  failed: {
    label: "Failed",
    className: "bg-alert-soft text-alert",
    icon: CircleAlert,
  },
};

/** The plain-words status, as the badge shows it. */
export function callStatusLabel(status: CallStatus): string {
  return STATUS[status].label;
}

export const IN_PROGRESS: CallStatus[] = [
  "uploading",
  "queued",
  "transcribing",
  "grading",
];

export function CallStatusBadge({
  status,
  className,
}: {
  status: CallStatus;
  className?: string;
}) {
  const s = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        s.className,
        className,
      )}
    >
      <s.icon
        className={cn(
          "size-3",
          s.spin && "animate-spin motion-reduce:animate-none",
        )}
        aria-hidden="true"
      />
      {s.label}
    </span>
  );
}

const LANGUAGES: Record<string, string> = {
  sw: "Swahili",
  en: "English",
  en_us: "English",
  en_uk: "English",
  fr: "French",
  ar: "Arabic",
};

export function languageName(code: string | null | undefined): string {
  if (!code) return "—";
  return LANGUAGES[code.toLowerCase()] ?? code.toUpperCase();
}

/** Why a call was or wasn't audited, in plain words. */
export const AUDIT_REASON: Record<string, string> = {
  upload: "Uploaded by hand",
  all: "Audit every call",
  sampled: "Picked by the audit sample",
  agent_minimum: "Agent's minimum for the period",
  manual: "Pulled in by a reviewer",
  too_short: "Shorter than the minimum length",
  limit_reached: "Audit limit reached for the period",
  not_selected: "Not picked by the audit sample",
  pilot_used: "Free pilot used; set up billing",
  billing_paused: "Paused: an invoice is overdue",
};

export const SOURCE_LABEL: Record<string, string> = {
  upload: "Upload",
  api: "API",
  amazon_connect: "Amazon Connect",
  genesys_cloud: "Genesys Cloud",
};
