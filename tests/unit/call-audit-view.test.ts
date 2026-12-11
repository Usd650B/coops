import { describe, expect, it } from "vitest";
import {
  activeMoment,
  areaPct,
  callComplianceOf,
  categoryScores,
  changedCriteria,
  criticalFailuresOf,
  fmt,
  improvementsOf,
  momentsOf,
  seekParamMs,
  strengthsOf,
  type AuditCriterion,
  type AuditFinding,
} from "@/lib/calls/audit-view";

const crit = (
  over: Partial<AuditCriterion> & Pick<AuditCriterion, "key">,
): AuditCriterion => ({
  label: over.key,
  sectionIndex: 0,
  section: "Opening",
  area: null,
  critical: false,
  verdict: "met",
  score: 5,
  max: 5,
  reasoning: null,
  requirement: null,
  source: null,
  startMs: null,
  needsReview: false,
  aiVerdict: null,
  ...over,
});

const finding = (
  over: Partial<AuditFinding> & Pick<AuditFinding, "id">,
): AuditFinding => ({
  ruleTitle: over.id,
  category: "disclosure",
  severity: "high",
  failsCall: false,
  recommendedAction: "",
  status: "pass",
  reviewedStatus: null,
  reviewStatus: null,
  reviewNote: null,
  reviewedBy: null,
  reviewedAt: null,
  reasoning: "",
  startMs: null,
  confidence: null,
  ...over,
});

describe("categoryScores", () => {
  it("adds points per section in scorecard order, leaving out criteria that didn't apply", () => {
    const scores = categoryScores([
      crit({
        key: "solve",
        sectionIndex: 1,
        section: "Resolution",
        score: 5,
        max: 10,
        verdict: "partial",
      }),
      crit({
        key: "greet",
        sectionIndex: 0,
        section: "Opening",
        score: 5,
        max: 5,
      }),
      crit({
        key: "verify",
        sectionIndex: 0,
        section: "Opening",
        score: 0,
        max: 10,
        verdict: "not_met",
      }),
      crit({
        key: "upsell",
        sectionIndex: 1,
        section: "Resolution",
        score: 0,
        max: 5,
        verdict: "not_applicable",
      }),
      crit({
        key: "close",
        sectionIndex: 2,
        section: "Closing",
        score: 0,
        max: 5,
        verdict: "not_applicable",
      }),
    ]);
    expect(scores).toEqual([
      {
        title: "Opening",
        area: null,
        earned: 5,
        max: 15,
        pct: 33.3,
        missed: 1,
        counted: 2,
      },
      {
        title: "Resolution",
        area: null,
        earned: 5,
        max: 10,
        pct: 50,
        missed: 0,
        counted: 1,
      },
      {
        title: "Closing",
        area: null,
        earned: 0,
        max: 0,
        pct: null,
        missed: 0,
        counted: 0,
      },
    ]);
  });
});

describe("areaPct", () => {
  it("is the share of points earned in one performance area", () => {
    const criteria = [
      crit({
        key: "a",
        area: "communication",
        score: 3,
        max: 4,
        verdict: "partial",
      }),
      crit({ key: "b", area: "communication", score: 4, max: 4 }),
      crit({
        key: "c",
        area: "communication",
        score: 0,
        max: 4,
        verdict: "not_applicable",
      }),
      crit({
        key: "d",
        area: "resolution",
        score: 0,
        max: 10,
        verdict: "not_met",
      }),
    ];
    expect(areaPct(criteria, "communication")).toBe(87.5);
    expect(areaPct(criteria, "resolution")).toBe(0);
    expect(areaPct(criteria, "greeting")).toBeNull();
  });
});

describe("strengths and areas to improve", () => {
  const criteria = [
    crit({ key: "greet", max: 5 }),
    crit({ key: "verify", max: 10, critical: true }),
    crit({ key: "empathy", max: 10 }),
    crit({ key: "hold", max: 5, score: 2.5, verdict: "partial" }),
    crit({ key: "solve", max: 20, score: 10, verdict: "partial" }),
    crit({ key: "close", max: 5, score: 0, verdict: "not_met" }),
    crit({
      key: "consent",
      max: 5,
      score: 0,
      verdict: "not_met",
      critical: true,
    }),
    crit({ key: "upsell", max: 5, score: 0, verdict: "not_applicable" }),
  ];

  it("lists met criteria, critical first, then the most points", () => {
    expect(strengthsOf(criteria).map((c) => c.key)).toEqual([
      "verify",
      "empathy",
      "greet",
    ]);
    expect(strengthsOf(criteria, 1).map((c) => c.key)).toEqual(["verify"]);
  });

  it("lists missed criteria, critical ones first, then the most points lost", () => {
    expect(improvementsOf(criteria).map((c) => c.key)).toEqual([
      "consent",
      "solve",
      "close",
      "hold",
    ]);
  });
});

describe("moments in the call", () => {
  const criteria = [
    crit({ key: "greet", startMs: 4000 }),
    crit({ key: "verify", startMs: 30_000, verdict: "not_met", score: 0 }),
    crit({ key: "solve", startMs: null }),
  ];
  const findings = [
    finding({
      id: "f1",
      ruleTitle: "Recording notice",
      startMs: 4000,
      status: "fail",
    }),
    finding({
      id: "f2",
      ruleTitle: "Fees disclosed",
      startMs: 90_000,
      status: "fail",
      reviewedStatus: "pass",
      reviewStatus: "dismissed",
    }),
  ];
  const moments = momentsOf(criteria, findings);

  it("lists every timed result in call order, failures first at the same time", () => {
    expect(moments.map((m) => [m.id, m.ms, m.tone])).toEqual([
      ["finding:f1", 4000, "fail"],
      ["criterion:greet", 4000, "pass"],
      ["criterion:verify", 30_000, "fail"],
      ["finding:f2", 90_000, "pass"],
    ]);
  });

  it("shows a reviewer's decision rather than the AI's result", () => {
    expect(moments.at(-1)?.detail).toBe("Passed");
    expect(moments[2]?.detail).toBe("Not met");
  });

  it("knows which moment is playing", () => {
    expect(activeMoment(moments, 3999)).toBeNull();
    expect(activeMoment(moments, 4000)?.id).toBe("criterion:greet");
    expect(activeMoment(moments, 60_000)?.id).toBe("criterion:verify");
    expect(activeMoment(moments, 10 * 60_000)?.id).toBe("finding:f2");
    expect(activeMoment([], 1000)).toBeNull();
  });
});

describe("callComplianceOf", () => {
  it("matches the calls list: breach, then waiting for review, then passed", () => {
    expect(callComplianceOf([])).toBe("unchecked");
    expect(
      callComplianceOf([finding({ id: "a", status: "not_applicable" })]),
    ).toBe("unchecked");
    expect(callComplianceOf([finding({ id: "a", status: "pass" })])).toBe(
      "passed",
    );
    expect(
      callComplianceOf([
        finding({ id: "a", status: "pass" }),
        finding({ id: "b", status: "unclear", reviewStatus: "open" }),
      ]),
    ).toBe("review");
    expect(
      callComplianceOf([
        finding({ id: "a", status: "fail" }),
        finding({ id: "b", status: "unclear", reviewStatus: "open" }),
      ]),
    ).toBe("breach");
  });

  it("goes by the reviewer's decision when there is one", () => {
    expect(
      callComplianceOf([
        finding({
          id: "a",
          status: "fail",
          reviewedStatus: "pass",
          reviewStatus: "dismissed",
        }),
      ]),
    ).toBe("passed");
  });
});

describe("criticalFailuresOf", () => {
  it("keeps failures that fail the call apart from ordinary deductions", () => {
    const failures = criticalFailuresOf(
      [
        crit({
          key: "verify",
          critical: true,
          verdict: "not_met",
          score: 0,
          startMs: 30_000,
        }),
        crit({ key: "consent", critical: true, verdict: "met" }),
        crit({ key: "close", verdict: "not_met", score: 0 }),
      ],
      [
        finding({ id: "a", status: "fail", failsCall: true }),
        finding({ id: "b", status: "fail", severity: "critical" }),
        finding({ id: "c", status: "fail", severity: "high" }),
        finding({
          id: "d",
          status: "fail",
          severity: "critical",
          reviewedStatus: "pass",
          reviewStatus: "dismissed",
        }),
      ],
    );
    expect(failures.map((f) => [f.id, f.detail, f.startMs])).toEqual([
      ["criterion:verify", "Critical criterion not met", 30_000],
      ["finding:a", "Compliance rule that fails the call", null],
      ["finding:b", "Critical compliance rule failed", null],
    ]);
  });
});

describe("changedCriteria", () => {
  it("counts criteria with a different verdict or different points", () => {
    const before = [
      { key: "a", verdict: "met" as const, score: 5 },
      { key: "b", verdict: "partial" as const, score: 5 },
      { key: "c", verdict: "not_met" as const, score: 0 },
    ];
    expect(changedCriteria(before, before)).toBe(0);
    expect(
      changedCriteria(before, [
        { key: "a", verdict: "not_met", score: 0 },
        { key: "b", verdict: "partial", score: 7 },
        { key: "c", verdict: "not_met", score: 0 },
      ]),
    ).toBe(2);
  });
});

describe("seekParamMs", () => {
  it("reads whole seconds from a link to a time in the call", () => {
    expect(seekParamMs("90")).toBe(90_000);
    expect(seekParamMs("0")).toBe(0);
    expect(seekParamMs(["12", "40"])).toBe(12_000);
    expect(seekParamMs("21600")).toBe(21_600_000);
  });

  it("ignores anything else", () => {
    expect(seekParamMs(undefined)).toBeNull();
    expect(seekParamMs("")).toBeNull();
    expect(seekParamMs("1:30")).toBeNull();
    expect(seekParamMs("-5")).toBeNull();
    expect(seekParamMs("12.5")).toBeNull();
    expect(seekParamMs("21601")).toBeNull();
    expect(seekParamMs("999999")).toBeNull();
  });
});

describe("fmt", () => {
  it("shows whole numbers as they are and others to one decimal place", () => {
    expect(fmt(5)).toBe("5");
    expect(fmt(72.5)).toBe("72.5");
    expect(fmt(72.46)).toBe("72.5");
    expect(fmt(0)).toBe("0");
  });
});
