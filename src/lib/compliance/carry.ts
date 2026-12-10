import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { failsCall } from "./findings";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Copies an evaluation's compliance findings (with their review decisions) onto a newer
 * evaluation of the same call, such as a human review, so compliance history follows the
 * call's final score. Returns whether the copied findings fail the call.
 */
export async function carryFindings(
  admin: Admin,
  fromEvaluationId: string,
  toEvaluationId: string,
): Promise<boolean> {
  const { data: rows } = await admin
    .from("compliance_findings")
    .select("*")
    .eq("evaluation_id", fromEvaluationId);
  if (!rows?.length) return false;
  await admin.from("compliance_findings").insert(
    rows.map((f) => {
      const copy: Partial<typeof f> = { ...f, evaluation_id: toEvaluationId };
      delete copy.id;
      delete copy.created_at;
      return copy as Omit<typeof f, "id" | "created_at">;
    }),
  );
  return failsCall(rows);
}
