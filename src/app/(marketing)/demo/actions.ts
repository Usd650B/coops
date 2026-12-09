"use server";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { requestMeta } from "@/lib/auth/request-meta";
import { logger } from "@/lib/logger";

export type DemoState =
  | { ok: true; message: string }
  | { ok: false; message?: string; errors?: Partial<Record<string, string>>; values?: Record<string, string> }
  | undefined;

const schema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid work email").max(254),
  company: z.string().trim().min(1, "Enter your company").max(160),
  country: z.string().trim().max(80).optional(),
  monthly_calls: z.string().trim().max(40).optional(),
  message: z.string().trim().max(2000).optional(),
});

export async function requestDemo(_prev: DemoState, formData: FormData): Promise<DemoState> {
  const raw = Object.fromEntries(["name", "email", "company", "country", "monthly_calls", "message"].map((k) => [k, String(formData.get(k) ?? "")]));
  // Honeypot: bots fill every field. Pretend success, store nothing.
  if (String(formData.get("website") ?? "") !== "") return { ok: true, message: "Thanks — we'll be in touch." };

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return { ok: false, errors, values: raw };
  }

  const { ip } = await requestMeta();
  const allowed = await checkRateLimit(`demo:ip:${ip ?? "unknown"}`, { limit: 5, windowSeconds: 60 * 60 });
  if (!allowed) return { ok: false, message: "Too many requests. Please try again later.", values: raw };

  const d = parsed.data;
  const { error } = await createAdminClient()
    .from("demo_requests")
    .insert({ ...d, country: d.country || null, monthly_calls: d.monthly_calls || null, message: d.message || null });
  if (error) {
    logger.error("demo_request.insert_failed", { err: error.message });
    return { ok: false, message: "Something went wrong. Please try again.", values: raw };
  }
  return { ok: true, message: "Thanks — we'll reply within one working day to arrange a time." };
}
