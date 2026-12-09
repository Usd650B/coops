"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  ClipboardCheck,
  RotateCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  auditCallNow,
  deleteCall,
  gradeCallNow,
  retryCall,
  setCallAgent,
  swapCallSpeakers,
} from "@/app/(app)/calls-actions";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (
    fn: () => Promise<{ ok: boolean; message?: string }>,
    after?: () => void,
  ) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.message ?? "Something went wrong.");
      else {
        if (res.message) toast.success(res.message);
        after?.();
        router.refresh();
      }
    });
  return { pending, run, router };
}

export function RetryCallButton({
  callId,
  size = "sm",
}: {
  callId: string;
  size?: "sm" | "default";
}) {
  const { pending, run } = useAction();
  return (
    <Button
      size={size}
      variant="outline"
      disabled={pending}
      onClick={() => run(() => retryCall(callId))}
    >
      <RotateCw className={pending ? "animate-spin" : undefined} /> Retry
    </Button>
  );
}

export function AuditCallButton({
  callId,
  size = "sm",
}: {
  callId: string;
  size?: "sm" | "default";
}) {
  const { pending, run } = useAction();
  return (
    <Button
      size={size}
      variant="outline"
      disabled={pending}
      onClick={() => run(() => auditCallNow(callId))}
    >
      <ClipboardCheck /> Audit this call
    </Button>
  );
}

export function GradeCallButton({
  callId,
  again = false,
}: {
  callId: string;
  again?: boolean;
}) {
  const { pending, run } = useAction();
  return (
    <Button
      size="sm"
      variant={again ? "ghost" : "outline"}
      disabled={pending}
      onClick={() => run(() => gradeCallNow(callId))}
    >
      <Sparkles /> {again ? "Grade again" : "Grade this call"}
    </Button>
  );
}

export function SwapSpeakersButton({ callId }: { callId: string }) {
  const { pending, run } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => run(() => swapCallSpeakers(callId))}
    >
      <ArrowLeftRight /> Swap agent and customer
    </Button>
  );
}

export function DeleteCallButton({
  callId,
  listHref,
}: {
  callId: string;
  listHref: string;
}) {
  const { pending, run, router } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      className="text-alert hover:text-alert"
      disabled={pending}
      onClick={() => {
        if (
          !window.confirm(
            "Delete this call? Its audio and transcript are removed permanently. This can't be undone.",
          )
        )
          return;
        run(
          () => deleteCall(callId),
          () => router.replace(listHref),
        );
      }}
    >
      <Trash2 /> Delete
    </Button>
  );
}

export function AgentSelect({
  callId,
  agentId,
  agents,
}: {
  callId: string;
  agentId: string | null;
  agents: { id: string; display_name: string }[];
}) {
  const { pending, run } = useAction();
  return (
    <select
      aria-label="Agent on this call"
      disabled={pending}
      defaultValue={agentId ?? ""}
      onChange={(e) => run(() => setCallAgent(callId, e.target.value || null))}
      className="border-input bg-card focus-visible:ring-ring/40 h-8 max-w-[220px] rounded-md border px-2 text-sm outline-none focus-visible:ring-[3px]"
    >
      <option value="">Unassigned</option>
      {agents.map((a) => (
        <option key={a.id} value={a.id}>
          {a.display_name}
        </option>
      ))}
    </select>
  );
}
