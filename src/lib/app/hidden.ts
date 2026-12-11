/**
 * Areas hidden while the product is kept simple. Their code stays; visiting them goes to the
 * dashboard. Paths are relative to /app/[orgSlug].
 */
export const HIDDEN_SECTIONS = [
  "review",
  "alerts",
  "coaching",
  "calibration",
  "analytics",
  "insights",
  "settings/vocabulary",
  "settings/audit-limits",
] as const;

/**
 * Hidden areas the sidebar already links to, because their rebuilt page is on the way. Their
 * own path shows the sidebar's "on the way" placeholder instead of sending people to the
 * dashboard; anything under them still goes to the dashboard.
 */
const SIDEBAR_PAGES_ON_THE_WAY = ["coaching", "insights", "analytics"] as const;

/** Where the placeholder for an on-the-way sidebar page is served (the URL doesn't change). */
export const ON_THE_WAY_SEGMENT = "on-the-way";

/**
 * The placeholder path to show for a hidden sidebar page, such as /app/acme/on-the-way/coaching
 * for /app/acme/coaching, or null when the path isn't one.
 */
export function onTheWayPath(path: string): string | null {
  const m = /^\/app\/([^/]+)\/([^/]+)\/?$/.exec(path);
  if (!m) return null;
  const [, org, section] = m;
  return (SIDEBAR_PAGES_ON_THE_WAY as readonly string[]).includes(section!)
    ? `/app/${org}/${ON_THE_WAY_SEGMENT}/${section}`
    : null;
}

/** True when an /app/... path points into a hidden area. */
export function isHiddenAppPath(path: string): boolean {
  const m = /^\/app\/[^/]+\/(.+)$/.exec(path);
  if (!m) return false;
  const rest = m[1]!;
  return HIDDEN_SECTIONS.some((h) => rest === h || rest.startsWith(`${h}/`));
}
