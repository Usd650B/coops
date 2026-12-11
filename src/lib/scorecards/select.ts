/**
 * Which scorecard, and which version of it, scores a call. Pure: no I/O.
 *
 * A scorecard can be limited to departments and to call types (a direction such as "inbound",
 * or a queue / service name). The most specific scorecard that matches the call wins; the
 * organization's default scorecard is the fallback.
 */

export type CardForSelection = {
  id: string;
  is_default: boolean;
  department_ids: string[];
  call_types: string[];
  current_version_id: string | null;
};

export type CallForSelection = {
  departmentId: string | null;
  direction: string | null;
  queue: string | null;
};

const norm = (s: string) => s.trim().toLowerCase();

export function pickScorecard<T extends CardForSelection>(
  cards: T[],
  call: CallForSelection,
): T | null {
  const types = [call.direction, call.queue]
    .filter((t): t is string => Boolean(t && t.trim()))
    .map(norm);
  let best: { card: T; rank: number } | null = null;
  for (const card of cards) {
    if (!card.current_version_id) continue;
    const byDepartment = card.department_ids.length > 0;
    const byType = card.call_types.length > 0;
    if (
      byDepartment &&
      (!call.departmentId || !card.department_ids.includes(call.departmentId))
    )
      continue;
    if (byType && !card.call_types.some((t) => types.includes(norm(t))))
      continue;
    // Department and type matches beat broad scorecards; on a tie the default wins.
    const rank =
      (byDepartment ? 4 : 0) + (byType ? 2 : 0) + (card.is_default ? 1 : 0);
    if (!best || rank > best.rank) best = { card, rank };
  }
  return best?.card ?? null;
}

/** The effective date of a version that scores every call, whenever the call was made. */
export const EVERY_CALL = "1970-01-01T00:00:00.000Z";

export function forEveryCall(effectiveFrom: string): boolean {
  return Date.parse(effectiveFrom) <= 0;
}

export type VersionForSelection = {
  id: string;
  version: number;
  effective_from: string;
};

/**
 * The newest version already in effect at the call's time. A version published with a future
 * effective date waits; when none is in effect yet, the oldest version is used.
 */
export function pickVersion<T extends VersionForSelection>(
  versions: T[],
  at: Date,
): T | null {
  const sorted = [...versions].sort((a, b) => b.version - a.version);
  return (
    sorted.find((v) => Date.parse(v.effective_from) <= at.getTime()) ??
    sorted[sorted.length - 1] ??
    null
  );
}
