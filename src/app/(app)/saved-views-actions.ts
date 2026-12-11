"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { savedViewQuery } from "@/lib/calls/list-params";

/**
 * A person's own saved views of the All calls table. Writes use the person's session, so
 * row-level security limits each view to its owner within an organization they belong to.
 */

type Result = { ok: true; message?: string } | { ok: false; message: string };

const MAX_VIEWS = 30;
const uuid = z.string().uuid();
const nameSchema = z
  .string()
  .trim()
  .min(1, "Name the view")
  .max(60, "Keep the name under 60 characters");

async function membership(orgId: string) {
  if (!uuid.safeParse(orgId).success) return null;
  await requireUser();
  return (
    (await getMemberships()).find((m) => m.organization.id === orgId) ?? null
  );
}

/** Saves the table's current filters and sorting under a name. */
export async function saveCallView(
  orgId: string,
  name: string,
  query: string,
): Promise<Result> {
  const m = await membership(orgId);
  if (!m) return { ok: false, message: "You don't have access to this." };
  const parsedName = nameSchema.safeParse(name);
  if (!parsedName.success)
    return {
      ok: false,
      message: parsedName.error.issues[0]?.message ?? "Name the view",
    };
  const clean = savedViewQuery(String(query).slice(0, 1000));
  if (!clean)
    return {
      ok: false,
      message: "Choose a filter or sorting first; this is the standard view.",
    };
  const user = await requireUser();
  const supabase = await createClient();
  const { count } = await supabase
    .from("saved_filters")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId)
    .eq("user_id", user.id)
    .eq("page", "calls");
  if ((count ?? 0) >= MAX_VIEWS)
    return {
      ok: false,
      message: `You can keep up to ${MAX_VIEWS} views. Delete one first.`,
    };
  const { error } = await supabase.from("saved_filters").insert({
    org_id: orgId,
    user_id: user.id,
    page: "calls",
    name: parsedName.data,
    query: clean,
  });
  if (error?.code === "23505")
    return {
      ok: false,
      message: `You already have a view called ${parsedName.data}.`,
    };
  if (error)
    return { ok: false, message: "Couldn't save the view. Try again." };
  revalidatePath(`/app/${m.organization.slug}/calls`);
  return { ok: true, message: `Saved as ${parsedName.data}.` };
}

export async function deleteCallView(
  orgId: string,
  viewId: string,
): Promise<Result> {
  const m = await membership(orgId);
  if (!m || !uuid.safeParse(viewId).success)
    return { ok: false, message: "View not found." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_filters")
    .delete()
    .eq("id", viewId)
    .eq("org_id", orgId)
    .select("name");
  if (error || !data?.length) return { ok: false, message: "View not found." };
  revalidatePath(`/app/${m.organization.slug}/calls`);
  return { ok: true, message: `${data[0]?.name ?? "View"} deleted.` };
}
