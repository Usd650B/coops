import { describe, expect, it } from "vitest";
import {
  focusProgress,
  metRate,
  sessionDate,
  weakestCriteria,
} from "@/lib/coaching/coaching";
import {
  bucketDates,
  delta,
  orgUtcOffsetHours,
  rate,
  resolvePeriod,
} from "@/lib/analytics/period";

describe("weakest criteria", () => {
  it("ranks the most missed first and ignores thin or perfect ones", () => {
    const out = weakestCriteria([
      { key: "greet", applicable: 10, met: 10 },
      { key: "verify", applicable: 10, met: 4 },
      { key: "close", applicable: 10, met: 7 },
      { key: "rare", applicable: 2, met: 0 },
      { key: "empathy", applicable: 20, met: 8 },
    ]);
    expect(out.map((c) => c.key)).toEqual(["empathy", "verify", "close"]);
    expect(out[0]!.rate).toBe(40);
  });

  it("caps the list", () => {
    expect(weakestCriteria([{ key: "a", applicable: 5, met: 1 }], 0)).toEqual(
      [],
    );
    expect(metRate({ key: "x", applicable: 0, met: 0 })).toBeNull();
  });
});

describe("focus progress", () => {
  const cur = (met: number, applicable = 10) => ({ key: "k", met, applicable });
  it("needs enough calls", () => {
    expect(
      focusProgress({ baseline: 40, current: null, target: 80 }).state,
    ).toBe("no_data");
    expect(
      focusProgress({ baseline: 40, current: cur(2, 2), target: 80 }).state,
    ).toBe("no_data");
  });
  it("compares against target, then the starting point", () => {
    expect(
      focusProgress({ baseline: 40, current: cur(8), target: 80 }),
    ).toEqual({ state: "achieved", rate: 80 });
    expect(
      focusProgress({ baseline: 40, current: cur(5), target: 80 }).state,
    ).toBe("improving");
    expect(
      focusProgress({ baseline: 40, current: cur(4), target: 80 }).state,
    ).toBe("flat");
    expect(
      focusProgress({ baseline: 60, current: cur(4), target: 80 }).state,
    ).toBe("slipping");
    expect(
      focusProgress({ baseline: null, current: cur(4), target: 80 }).state,
    ).toBe("flat");
  });
});

describe("periods", () => {
  const now = new Date("2026-12-10T09:00:00Z");
  it("defaults to 30 days and gives the previous window", () => {
    const p = resolvePeriod("bogus", now);
    expect(p.key).toBe("30d");
    expect(p.bucket).toBe("day");
    expect(p.from).toBe("2026-11-10T09:00:00.000Z");
    expect(p.prevFrom).toBe("2026-10-11T09:00:00.000Z");
    expect(resolvePeriod("90d", now).bucket).toBe("week");
  });
  it("lists every local day, and Monday-started weeks", () => {
    const days = bucketDates(resolvePeriod("7d", now), 3);
    expect(days[0]).toBe("2026-12-03");
    expect(days.at(-1)).toBe("2026-12-10");
    expect(days).toHaveLength(8);
    const weeks = bucketDates(resolvePeriod("90d", now), 3);
    for (const w of weeks)
      expect(new Date(`${w}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(weeks.at(-1)).toBe("2026-12-07");
  });
  it("small helpers", () => {
    expect(rate(1, 3)).toBe(33.3);
    expect(rate(1, 0)).toBeNull();
    expect(delta(80, 72.5)).toBe(7.5);
    expect(delta(null, 1)).toBeNull();
    expect(orgUtcOffsetHours("RW")).toBe(2);
    expect(orgUtcOffsetHours("KE")).toBe(3);
    expect(sessionDate("2026-12-14")).toBe("Mon 14 Dec");
    expect(sessionDate(null)).toBe("No date set");
  });
});
