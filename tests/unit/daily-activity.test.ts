import { describe, expect, it } from "vitest";
import {
  activityTotals,
  readDailyActivity,
  todayAndYesterday,
} from "@/lib/analytics/daily";

const rows = [
  {
    day: "2026-12-12",
    received: "3",
    prepared: 2,
    audited: 2,
    scored: 2,
    score_sum: "151",
    critical: 1,
  },
  {
    day: "2026-12-11",
    received: 1,
    prepared: 0,
    audited: 0,
    scored: 0,
    score_sum: "0",
    critical: 0,
  },
];

describe("daily activity", () => {
  it("reads the database rows in day order, with the day's average score", () => {
    const days = readDailyActivity(rows);
    expect(days.map((d) => d.day)).toEqual(["2026-12-11", "2026-12-12"]);
    expect(days[1]).toEqual({
      day: "2026-12-12",
      received: 3,
      prepared: 2,
      audited: 2,
      avgQa: 75.5,
      critical: 1,
    });
    expect(days[0]!.avgQa).toBeNull();
    expect(readDailyActivity(null)).toEqual([]);
  });

  it("finds today and yesterday, empty when the database has no row", () => {
    const days = readDailyActivity(rows);
    const { today, yesterday } = todayAndYesterday(
      days,
      "2026-12-12",
      "2026-12-11",
    );
    expect(today.received).toBe(3);
    expect(yesterday.received).toBe(1);
    const none = todayAndYesterday([], "2026-12-13", "2026-12-12");
    expect(none.today).toEqual({
      day: "2026-12-13",
      received: 0,
      prepared: 0,
      audited: 0,
      avgQa: null,
      critical: 0,
    });
  });

  it("totals days, weighting the average by audited calls", () => {
    const days = [
      ...readDailyActivity(rows),
      {
        day: "2026-12-10",
        received: 4,
        prepared: 4,
        audited: 1,
        avgQa: 50,
        critical: 0,
      },
    ];
    const t = activityTotals(days);
    expect(t).toMatchObject({
      received: 8,
      prepared: 6,
      audited: 3,
      critical: 1,
    });
    // (75.5 × 2 + 50 × 1) / 3 = 67
    expect(t.avgQa).toBe(67);
    expect(activityTotals([]).avgQa).toBeNull();
  });
});
