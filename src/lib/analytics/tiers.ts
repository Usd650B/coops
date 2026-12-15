/**
 * Score tiers used across the Overview, Leaderboard and reports: one set of bands so the same
 * score always reads the same way. Colours come from Coops' own status tokens.
 */
export const SCORE_TIERS = [
  { key: "excellent", label: "Excellent", min: 85, range: "85% and up" },
  { key: "good", label: "Good", min: 70, range: "70–84%" },
  { key: "review", label: "Needs review", min: 50, range: "50–69%" },
  { key: "poor", label: "Poor", min: 0, range: "Below 50%" },
] as const;

export type TierKey = (typeof SCORE_TIERS)[number]["key"];

export function tierOf(pct: number | null | undefined): TierKey | null {
  if (pct == null || Number.isNaN(pct)) return null;
  return (SCORE_TIERS.find((t) => pct >= t.min) ?? SCORE_TIERS[3]).key;
}

export function isTierKey(v: unknown): v is TierKey {
  return SCORE_TIERS.some((t) => t.key === v);
}

/** Text colour for a tier. */
export const TIER_TEXT: Record<TierKey, string> = {
  excellent: "text-pass",
  good: "text-foreground",
  review: "text-review",
  poor: "text-alert",
};

/** Fill colour for a tier's bar segment or score bar. */
export const TIER_FILL: Record<TierKey, string> = {
  excellent: "bg-pass",
  good: "bg-series",
  review: "bg-review",
  poor: "bg-alert",
};

/** A tier chip: soft fill, matching text. */
export const TIER_CHIP: Record<TierKey, string> = {
  excellent: "bg-pass-soft text-pass",
  good: "bg-muted text-foreground",
  review: "bg-review-soft text-review",
  poor: "bg-alert-soft text-alert",
};

export function tierLabel(key: TierKey): string {
  return SCORE_TIERS.find((t) => t.key === key)?.label ?? key;
}
