/**
 * Areas parked while the product is kept to its seven pages. Their code stays; visiting them
 * goes to the overview. Paths are relative to /app/[orgSlug].
 */
export const HIDDEN_SECTIONS = [
  "agents",
  "teams",
  "coaching",
  "evaluations",
  "compliance",
  "review",
  "alerts",
  "calibration",
  "analytics",
  "insights",
  "settings/vocabulary",
  "settings/audit-limits",
] as const;

/** True when an /app/... path points into a hidden area. */
export function isHiddenAppPath(path: string): boolean {
  const m = /^\/app\/[^/]+\/(.+)$/.exec(path);
  if (!m) return false;
  const rest = m[1]!;
  return HIDDEN_SECTIONS.some((h) => rest === h || rest.startsWith(`${h}/`));
}
