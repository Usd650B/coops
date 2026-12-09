import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ReviewReason } from "@/lib/supabase/database.types";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Adds a call to the review queue for a reason. A call has at most one open item per
 * reason (unique index), so adding it twice is a no-op.
 */
export async function enqueueReview(
  admin: Admin,
  item: {
    orgId: string;
    callId: string;
    reason: ReviewReason;
    createdBy?: string | null;
    note?: string | null;
  },
): Promise<boolean> {
  const { error } = await admin.from("review_queue_items").insert({
    org_id: item.orgId,
    call_id: item.callId,
    reason: item.reason,
    created_by: item.createdBy ?? null,
    note: item.note?.slice(0, 300) || null,
  });
  if (error && error.code !== "23505") throw new Error(error.message);
  return !error;
}

/** Closes a call's open queue items (all, or only the given reasons). */
export async function closeReviewItems(
  admin: Admin,
  callId: string,
  opts: {
    status: "done" | "dismissed";
    by?: string | null;
    reasons?: ReviewReason[];
  },
) {
  let q = admin
    .from("review_queue_items")
    .update({
      status: opts.status,
      completed_at: new Date().toISOString(),
      completed_by: opts.by ?? null,
    })
    .eq("call_id", callId)
    .eq("status", "open");
  if (opts.reasons?.length) q = q.in("reason", opts.reasons);
  await q;
}

/** The next call waiting for this reviewer: theirs or unassigned, most urgent first. */
export async function nextInQueue(
  admin: Admin,
  orgId: string,
  userId: string,
  exclude?: string,
): Promise<string | null> {
  let q = admin
    .from("review_queue_items")
    .select("call_id")
    .eq("org_id", orgId)
    .eq("status", "open")
    .or(`assigned_to.is.null,assigned_to.eq.${userId}`)
    .order("reason") // enum order is the priority order
    .order("created_at")
    .limit(1);
  if (exclude) q = q.neq("call_id", exclude);
  const { data } = await q;
  return data?.[0]?.call_id ?? null;
}
