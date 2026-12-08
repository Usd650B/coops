import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { logger } from "@/lib/logger";

export type RateLimitRule = { limit: number; windowSeconds: number };

export const RATE_LIMITS = {
  login: { limit: 10, windowSeconds: 15 * 60 },
  signup: { limit: 5, windowSeconds: 60 * 60 },
  passwordReset: { limit: 5, windowSeconds: 60 * 60 },
  invite: { limit: 50, windowSeconds: 60 * 60 },
} satisfies Record<string, RateLimitRule>;

/**
 * Returns true when the action is allowed. Fails open (with an error log) if the database
 * is unreachable, because Supabase Auth applies its own server-side limits as a backstop.
 */
export async function checkRateLimit(key: string, rule: RateLimitRule): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("hit_rate_limit", {
    p_key: key,
    p_limit: rule.limit,
    p_window_seconds: rule.windowSeconds,
  });
  if (error) {
    logger.error("rate_limit.check_failed", { key, err: error.message });
    return true;
  }
  return data === true;
}
