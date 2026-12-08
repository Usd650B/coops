"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { changeMemberRole, removeMember, revokeInvitation } from "@/app/(app)/org-actions";
import { ROLE_LABELS } from "@/lib/orgs/roles";
import { initials } from "@/lib/utils";
import type { OrgRole } from "@/lib/supabase/database.types";

export function MemberRow(props: {
  orgId: string;
  userId: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  role: OrgRole;
  isMe: boolean;
  assignable: OrgRole[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [role, setOptimisticRole] = useOptimistic(props.role);

  const onRoleChange = (next: OrgRole) => {
    start(async () => {
      setOptimisticRole(next);
      const fd = new FormData();
      fd.set("orgId", props.orgId);
      fd.set("userId", props.userId);
      fd.set("role", next);
      const res = await changeMemberRole(fd);
      if (res.error) toast.error(res.error);
      else toast.success(`${props.name ?? props.email} is now ${ROLE_LABELS[next]}`);
    });
  };

  const onRemove = () => {
    const label = props.isMe ? "Leave this organization?" : `Remove ${props.name ?? props.email}?`;
    if (!window.confirm(label)) return;
    start(async () => {
      const fd = new FormData();
      fd.set("orgId", props.orgId);
      fd.set("userId", props.userId);
      const res = await removeMember(fd);
      if (res.error) toast.error(res.error);
      else if (props.isMe) {
        toast.success("You left the organization");
        router.push("/app");
      } else toast.success("Member removed");
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-3 px-6 py-3" aria-busy={pending}>
      <Avatar className="size-8">
        {props.avatarUrl && <AvatarImage src={props.avatarUrl} alt="" />}
        <AvatarFallback className="text-xs">{initials(props.name ?? props.email)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {props.name ?? props.email} {props.isMe && <span className="text-muted-foreground font-normal">(you)</span>}
        </p>
        <p className="text-muted-foreground truncate text-xs">{props.email}</p>
      </div>
      {props.assignable.length > 0 && !props.isMe ? (
        <label className="sr-only" htmlFor={`role-${props.userId}`}>
          Role for {props.name ?? props.email}
        </label>
      ) : null}
      {props.assignable.length > 0 && !props.isMe ? (
        <select
          id={`role-${props.userId}`}
          value={role}
          disabled={pending}
          onChange={(e) => onRoleChange(e.target.value as OrgRole)}
          className="border-input bg-card h-8 rounded-md border px-2 text-sm"
        >
          {props.assignable.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      ) : (
        <Badge variant="secondary">{ROLE_LABELS[role]}</Badge>
      )}
      {(props.assignable.length > 0 || props.isMe) && (
        <Button variant="ghost" size="sm" onClick={onRemove} disabled={pending}>
          {props.isMe ? "Leave" : "Remove"}
        </Button>
      )}
    </div>
  );
}

export function PendingInviteRow({ id, email, role, expiresAt }: { id: string; email: string; role: OrgRole; expiresAt: string }) {
  const expired = new Date(expiresAt).getTime() < Date.now();
  return (
    <form action={revokeInvitation} className="flex flex-wrap items-center gap-3 px-6 py-3">
      <input type="hidden" name="id" value={id} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{email}</p>
        <p className="text-muted-foreground text-xs">
          {ROLE_LABELS[role]} · {expired ? "Expired" : `Expires ${new Date(expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`}
        </p>
      </div>
      <Button type="submit" variant="ghost" size="sm">
        Revoke
      </Button>
    </form>
  );
}
