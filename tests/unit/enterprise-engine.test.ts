import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import {
  definitionSchema,
  scoreEvaluation,
  type Definition,
  type RawJudgement,
} from "@/lib/scorecards/definition";
import { pickScorecard, pickVersion } from "@/lib/scorecards/select";
import {
  failsCall,
  reviewOutcome,
  toFindings,
  type RuleForGrading,
} from "@/lib/compliance/findings";
import { buildSystemPrompt, gradeOutputSchema } from "@/lib/grading/prompt";
import { cleanTips } from "@/lib/grading/grade";
import type { Segment } from "@/lib/providers/transcription/types";

const crit = (
  key: string,
  points: number,
  extra: Partial<Definition["sections"][number]["criteria"][number]> = {},
) => ({
  key,
  label: key,
  guidance: "",
  points,
  type: "yes_no" as const,
  critical: false,
  allow_na: false,
  ...extra,
});

const def = (critical_rule?: "zero_score" | "fail_call"): Definition => ({
  critical_rule,
  sections: [
    {
      title: "Opening",
      area: "greeting",
      criteria: [crit("greet", 10), crit("verify", 10, { critical: true })],
    },
    {
      title: "Communication",
      area: "communication",
      criteria: [crit("tone", 20)],
    },
  ],
});

const judge = (
  key: string,
  verdict: RawJudgement["verdict"],
): RawJudgement => ({
  key,
  verdict,
  score: null,
  reasoning: "r",
  evidence: null,
  start_ms: null,
  end_ms: null,
  confidence: 0.9,
});

describe("critical-failure rule", () => {
  const judgements = [
    judge("greet", "met"),
    judge("verify", "not_met"),
    judge("tone", "met"),
  ];

  it("keeps old versions zeroing the score, and reports the earned score", () => {
    const r = scoreEvaluation(def(), 80, judgements);
    expect(r.autoFailed).toBe(true);
    expect(r.criticalRule).toBe("zero_score");
    expect(r.pct).toBe(0);
    expect(r.earnedPct).toBe(75);
    expect(r.passed).toBe(false);
  });

  it("fail_call fails the call but keeps the earned score", () => {
    const r = scoreEvaluation(def("fail_call"), 50, judgements);
    expect(r.criticalRule).toBe("fail_call");
    expect(r.pct).toBe(75);
    expect(r.earnedPct).toBe(75);
    expect(r.passed).toBe(false);
  });

  it("no rule fires when every critical criterion is met", () => {
    const r = scoreEvaluation(def("fail_call"), 50, [
      judge("greet", "met"),
      judge("verify", "met"),
      judge("tone", "not_met"),
    ]);
    expect(r.criticalRule).toBeNull();
    expect(r.pct).toBe(50);
    expect(r.passed).toBe(true);
  });

  it("tags each criterion with its section's area", () => {
    const r = scoreEvaluation(def(), 80, judgements);
    expect(r.criteria.map((c) => [c.key, c.area])).toEqual([
      ["greet", "greeting"],
      ["verify", "greeting"],
      ["tone", "communication"],
    ]);
  });

  it("parses old definitions without area or critical_rule", () => {
    const parsed = definitionSchema.parse({
      sections: [
        { title: "A", criteria: [{ ...crit("a", 5), label: "Asked" }] },
      ],
    });
    expect(parsed.critical_rule).toBeUndefined();
    const r = scoreEvaluation(parsed, 80, [judge("a", "met")]);
    expect(r.criteria[0]!.area).toBeNull();
  });
});

describe("pickScorecard", () => {
  const base = { current_version_id: "v", call_types: [], department_ids: [] };
  const cards = [
    { ...base, id: "default", is_default: true },
    { ...base, id: "sales", is_default: false, call_types: ["Outbound"] },
    { ...base, id: "cards", is_default: false, department_ids: ["d1"] },
    {
      ...base,
      id: "cards-in",
      is_default: false,
      department_ids: ["d1"],
      call_types: ["inbound"],
    },
  ];

  it("falls back to the default scorecard", () => {
    expect(
      pickScorecard(cards, { departmentId: null, direction: null, queue: null })
        ?.id,
    ).toBe("default");
  });

  it("matches call types case-insensitively, by direction or queue", () => {
    expect(
      pickScorecard(cards, {
        departmentId: null,
        direction: "outbound",
        queue: null,
      })?.id,
    ).toBe("sales");
    expect(
      pickScorecard(cards, {
        departmentId: null,
        direction: null,
        queue: " OUTBOUND ",
      })?.id,
    ).toBe("sales");
  });

  it("prefers the most specific match", () => {
    expect(
      pickScorecard(cards, {
        departmentId: "d1",
        direction: "inbound",
        queue: null,
      })?.id,
    ).toBe("cards-in");
    expect(
      pickScorecard(cards, {
        departmentId: "d1",
        direction: "outbound",
        queue: null,
      })?.id,
    ).toBe("cards");
  });

  it("skips scorecards without a published version", () => {
    expect(
      pickScorecard([{ ...cards[0]!, current_version_id: null }], {
        departmentId: null,
        direction: null,
        queue: null,
      }),
    ).toBeNull();
  });
});

describe("pickVersion", () => {
  const versions = [
    { id: "v1", version: 1, effective_from: "2026-01-01T00:00:00Z" },
    { id: "v2", version: 2, effective_from: "2026-06-01T00:00:00Z" },
    { id: "v3", version: 3, effective_from: "2027-01-01T00:00:00Z" },
  ];

  it("uses the newest version in effect at the call's time", () => {
    expect(pickVersion(versions, new Date("2026-07-01"))?.id).toBe("v2");
    expect(pickVersion(versions, new Date("2026-03-01"))?.id).toBe("v1");
  });

  it("uses the oldest version for calls before any is in effect", () => {
    expect(pickVersion(versions, new Date("2025-01-01"))?.id).toBe("v1");
  });
});

describe("compliance findings", () => {
  const rules: RuleForGrading[] = [
    {
      id: "r1",
      key: "verify_identity",
      title: "Verify identity",
      description: "Two security questions before account details.",
      category: "verification",
      severity: "critical",
      recommended_action: "Coach on verification",
      fails_call: true,
    },
    {
      id: "r2",
      key: "fee_disclosure",
      title: "Disclose fees",
      description: "",
      category: "disclosure",
      severity: "medium",
      recommended_action: "",
      fails_call: false,
    },
  ];
  const segments: Segment[] = [
    { speaker: "A", role: "agent", start_ms: 1000, end_ms: 2000, text: "Hi" },
    { speaker: "B", role: "customer", start_ms: 2000, end_ms: 3000, text: "x" },
  ] as Segment[];

  it("maps answers to findings, with times and review flags", () => {
    const f = toFindings(
      rules,
      {
        compliance: [
          {
            key: "verify_identity",
            evidence_quote: "q",
            turn: 1,
            reasoning: "Skipped the questions.",
            status: "fail",
            confidence: 0.9,
          },
          {
            key: "fee_disclosure",
            evidence_quote: null,
            turn: null,
            reasoning: "Stated the fee.",
            status: "pass",
            confidence: 0.95,
          },
        ],
      },
      segments,
    );
    expect(f[0]).toMatchObject({
      rule_key: "verify_identity",
      status: "fail",
      start_ms: 2000,
      review_status: "open",
      fails_call: true,
    });
    expect(f[1]).toMatchObject({ status: "pass", review_status: null });
    expect(failsCall(f)).toBe(true);
  });

  it("a rule the grader skipped is unclear, not a pass", () => {
    const f = toFindings(rules, { compliance: [] }, segments);
    expect(f.map((x) => x.status)).toEqual(["unclear", "unclear"]);
    expect(f.every((x) => x.review_status === "open")).toBe(true);
    expect(failsCall(f)).toBe(false);
  });

  it("low confidence opens a review even on a pass", () => {
    const f = toFindings(
      rules.slice(1),
      {
        compliance: [
          {
            key: "fee_disclosure",
            evidence_quote: null,
            turn: null,
            reasoning: "r",
            status: "pass",
            confidence: 0.3,
          },
        ],
      },
      segments,
    );
    expect(f[0]!.review_status).toBe("open");
  });

  it("a failure a reviewer reversed no longer fails the call", () => {
    expect(
      failsCall([
        { status: "fail", fails_call: true, reviewed_status: "pass" },
        { status: "fail", fails_call: false },
      ]),
    ).toBe(false);
  });

  it("a breach a reviewer found fails the call, whatever the AI said", () => {
    expect(
      failsCall([{ status: "unclear", fails_call: true, reviewed_status: "fail" }]),
    ).toBe(true);
    expect(
      failsCall([{ status: "pass", fails_call: true, reviewed_status: "fail" }]),
    ).toBe(true);
    expect(failsCall([{ status: "fail", fails_call: true, reviewed_status: null }])).toBe(true);
  });

  it("records a review next to the AI's result", () => {
    expect(reviewOutcome("fail", "fail")).toEqual({
      review_status: "confirmed",
      reviewed_status: null,
    });
    expect(reviewOutcome("fail", "pass")).toEqual({
      review_status: "disputed",
      reviewed_status: "pass",
    });
    expect(reviewOutcome("unclear", "fail")).toEqual({
      review_status: "confirmed",
      reviewed_status: "fail",
    });
    expect(reviewOutcome("pass", "not_applicable")).toEqual({
      review_status: "dismissed",
      reviewed_status: "not_applicable",
    });
    expect(reviewOutcome("not_applicable", "fail")).toEqual({
      review_status: "disputed",
      reviewed_status: "fail",
    });
  });
});

describe("grading prompt", () => {
  it("lists compliance rules and asks for one entry per rule", () => {
    const prompt = buildSystemPrompt(
      def(),
      [],
      [
        {
          key: "verify_identity",
          title: "Verify identity",
          description: "Two questions.",
          category: "verification",
          severity: "critical",
        },
      ],
    );
    expect(prompt).toContain("Rule: Verify identity");
    expect(prompt).toContain(
      "one compliance entry for each of these rule keys, in this order: verify_identity",
    );
  });

  it("says there are no rules when there are none", () => {
    expect(buildSystemPrompt(def())).toContain(
      "There are no compliance rules: return an empty compliance list.",
    );
  });

  it("output schema requires compliance, resolution and coaching tips", () => {
    const shape = gradeOutputSchema.shape;
    expect(Object.keys(shape)).toEqual(
      expect.arrayContaining(["compliance", "resolution", "coaching_tips"]),
    );
  });

  it("cleans coaching tips", () => {
    expect(cleanTips(["  a \n b ", "", "c", "d", "e"])).toEqual([
      "a b",
      "c",
      "d",
    ]);
  });
});
