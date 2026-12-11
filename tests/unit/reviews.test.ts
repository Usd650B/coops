import { describe, expect, it } from "vitest";
import {
  definitionSchema,
  scoreEvaluation,
  type Definition,
} from "@/lib/scorecards/definition";
import {
  allowedVerdicts,
  changedFromBase,
  inSample,
  reviewJudgements,
  validateReview,
  type BaseScore,
  type ReviewInput,
} from "@/lib/reviews/review";
import { computeCalibration } from "@/lib/reviews/calibration";

const def: Definition = definitionSchema.parse({
  sections: [
    {
      title: "Opening",
      criteria: [
        { key: "greet", label: "Greets the customer", points: 5 },
        {
          key: "verify",
          label: "Verifies identity",
          points: 10,
          critical: true,
        },
      ],
    },
    {
      title: "Resolution",
      criteria: [
        { key: "solve", label: "Solves the issue", points: 10, type: "scale" },
        { key: "upsell", label: "Offers a product", points: 5, allow_na: true },
      ],
    },
  ],
});

const base: BaseScore[] = [
  {
    key: "greet",
    verdict: "met",
    score: 5,
    reasoning: "Said hello.",
    evidence: "Habari",
    start_ms: 1000,
    end_ms: 2000,
  },
  {
    key: "verify",
    verdict: "not_met",
    score: 0,
    reasoning: "No ID check.",
    evidence: null,
    start_ms: null,
    end_ms: null,
  },
  {
    key: "solve",
    verdict: "partial",
    score: 5,
    reasoning: "Partly.",
    evidence: null,
    start_ms: null,
    end_ms: null,
  },
  {
    key: "upsell",
    verdict: "not_applicable",
    score: 0,
    reasoning: "n/a",
    evidence: null,
    start_ms: null,
    end_ms: null,
  },
];

const input = (
  key: string,
  verdict: ReviewInput["verdict"],
  points: number | null = null,
  comment: string | null = null,
): ReviewInput => ({ key, verdict, points, comment });

describe("allowedVerdicts", () => {
  it("offers partial only on scale criteria and n/a only where allowed", () => {
    const [greet, verify, solve, upsell] = def.sections.flatMap(
      (s) => s.criteria,
    );
    expect(allowedVerdicts(greet!)).toEqual(["met", "not_met"]);
    expect(allowedVerdicts(verify!)).toEqual(["met", "not_met"]);
    expect(allowedVerdicts(solve!)).toEqual(["met", "partial", "not_met"]);
    expect(allowedVerdicts(upsell!)).toEqual([
      "met",
      "not_met",
      "not_applicable",
    ]);
  });
});

describe("validateReview", () => {
  const full = [
    input("greet", "met"),
    input("verify", "met"),
    input("solve", "partial", 6),
    input("upsell", "not_applicable"),
  ];

  it("accepts a complete, valid review", () => {
    expect(validateReview(def, full)).toEqual({});
  });

  it("requires a verdict for every criterion", () => {
    expect(validateReview(def, full.slice(0, 3))).toEqual({
      upsell: "Choose a verdict",
    });
  });

  it("rejects verdicts the criterion doesn't allow", () => {
    const errs = validateReview(def, [
      input("greet", "partial", 2),
      input("verify", "not_applicable"),
      full[2]!,
      full[3]!,
    ]);
    expect(errs.greet).toMatch(/yes\/no/);
    expect(errs.verify).toMatch(/not applicable/);
  });

  it("requires partial points strictly between 0 and the maximum", () => {
    for (const pts of [null, 0, 10, 12, Number.NaN])
      expect(
        validateReview(def, [
          full[0]!,
          full[1]!,
          input("solve", "partial", pts),
          full[3]!,
        ]).solve,
      ).toMatch(/Partial points/);
  });

  it("flags criteria that aren't on the scorecard", () => {
    expect(validateReview(def, [...full, input("ghost", "met")])[""]).toMatch(
      /scorecard changed/,
    );
  });
});

describe("reviewJudgements", () => {
  it("keeps evidence and, for unchanged verdicts, the original reasoning", () => {
    const [greet] = reviewJudgements([input("greet", "met")], base);
    expect(greet).toMatchObject({
      verdict: "met",
      reasoning: "Said hello.",
      evidence: "Habari",
      start_ms: 1000,
      confidence: 1,
    });
  });

  it("drops the old reasoning when the verdict changes without a comment", () => {
    const [verify] = reviewJudgements([input("verify", "met")], base);
    expect(verify!.reasoning).toBe("");
  });

  it("uses the reviewer's comment as the reasoning", () => {
    const [verify] = reviewJudgements(
      [input("verify", "met", null, "  Asked for date of birth at 0:42. ")],
      base,
    );
    expect(verify!.reasoning).toBe("Asked for date of birth at 0:42.");
  });

  it("scores a reviewer's override with the scorecard's rules", () => {
    // The AI auto-failed the call on the critical criterion; the reviewer disagrees.
    const ai = scoreEvaluation(
      def,
      80,
      reviewJudgements(
        base.map((b) =>
          input(b.key, b.verdict, b.verdict === "partial" ? b.score : null),
        ),
        base,
      ),
    );
    expect(ai.autoFailed).toBe(true);
    expect(ai.pct).toBe(0);

    const human = scoreEvaluation(
      def,
      80,
      reviewJudgements(
        [
          input("greet", "met"),
          input("verify", "met"),
          input("solve", "partial", 7.5),
          input("upsell", "not_applicable"),
        ],
        base,
      ),
    );
    expect(human.autoFailed).toBe(false);
    expect(human.needsReview).toBe(false);
    expect(human.total).toBe(22.5); // 5 + 10 + 7.5; upsell drops out of the maximum
    expect(human.max).toBe(25);
    expect(human.pct).toBe(90);
    expect(human.passed).toBe(true);
  });
});

describe("inSample", () => {
  it("samples roughly the given share and never at 0%", () => {
    expect(inSample(0, 0)).toBe(false);
    expect(inSample(5, 0.049)).toBe(true);
    expect(inSample(5, 0.05)).toBe(false);
    expect(inSample(100, 0.9999)).toBe(true);
  });
});

describe("computeCalibration", () => {
  const keys = ["greet", "verify", "solve"];

  it("finds consensus, agreement and how each reviewer compares", () => {
    const r = computeCalibration(keys, [
      {
        callId: "c1",
        reviews: [
          {
            reviewerId: "amina",
            pct: 80,
            verdicts: { greet: "met", verify: "met", solve: "partial" },
          },
          {
            reviewerId: "baraka",
            pct: 60,
            verdicts: { greet: "met", verify: "not_met", solve: "partial" },
          },
          {
            reviewerId: "chausiku",
            pct: 70,
            verdicts: { greet: "met", verify: "met", solve: "met" },
          },
        ],
        ai: {
          pct: 75,
          verdicts: { greet: "met", verify: "met", solve: "met" },
        },
      },
    ]);
    const call = r.calls[0]!;
    expect(call.meanPct).toBe(70);
    expect(call.minPct).toBe(60);
    expect(call.maxPct).toBe(80);
    expect(call.aiPct).toBe(75);
    const verify = call.criteria.find((c) => c.key === "verify")!;
    expect(verify.consensus).toBe("met");
    expect(verify.agreement).toBe(0.67);
    // greet 1, verify 2/3, solve 2/3
    expect(call.agreement).toBe(0.78);
    expect(r.agreement).toBe(0.78);
    // AI matched greet and verify, not solve
    expect(r.aiAgreement).toBe(0.67);

    const by = Object.fromEntries(r.reviewers.map((x) => [x.reviewerId, x]));
    expect(by.amina).toMatchObject({ agreement: 1, avgDiff: 10, scored: 1 });
    expect(by.baraka).toMatchObject({ agreement: 0.67, avgDiff: -10 });
    expect(by.chausiku).toMatchObject({ agreement: 0.67, avgDiff: 0 });
    expect(r.hardest.map((h) => h.key)).toEqual(["verify", "solve"]);
  });

  it("leaves consensus empty on an even split and skips it in the stats", () => {
    const r = computeCalibration(
      ["verify"],
      [
        {
          callId: "c1",
          reviews: [
            { reviewerId: "a", pct: 100, verdicts: { verify: "met" } },
            { reviewerId: "b", pct: 0, verdicts: { verify: "not_met" } },
          ],
          ai: null,
        },
      ],
    );
    expect(r.calls[0]!.criteria[0]!.consensus).toBeNull();
    expect(r.calls[0]!.agreement).toBe(0.5);
    expect(r.reviewers.every((x) => x.agreement === null)).toBe(true);
    expect(r.aiAgreement).toBeNull();
  });

  it("handles a session nobody scored", () => {
    const r = computeCalibration(keys, [
      { callId: "c1", reviews: [], ai: null },
    ]);
    expect(r.agreement).toBeNull();
    expect(r.reviewers).toEqual([]);
    expect(r.calls[0]!.meanPct).toBeNull();
  });
});

describe("changedFromBase", () => {
  it("counts a new verdict, or new points on a partial verdict, as a change", () => {
    const met = { verdict: "met" as const, score: 5 };
    const half = { verdict: "partial" as const, score: 5 };
    expect(changedFromBase({ verdict: "met", points: null }, met)).toBe(false);
    expect(changedFromBase({ verdict: "not_met", points: null }, met)).toBe(
      true,
    );
    expect(changedFromBase({ verdict: "partial", points: 5 }, half)).toBe(
      false,
    );
    expect(changedFromBase({ verdict: "partial", points: 7.5 }, half)).toBe(
      true,
    );
    expect(changedFromBase({ verdict: "met", points: null }, undefined)).toBe(
      true,
    );
  });
});

describe("validateReview against the score being revised", () => {
  const unchanged = [
    input("greet", "met"),
    input("verify", "not_met"),
    input("solve", "partial", 5),
    input("upsell", "not_applicable"),
  ];

  it("accepts the score as it stands with no comments (an approval)", () => {
    expect(validateReview(def, unchanged, base)).toEqual({});
  });

  it("requires a reason for every change", () => {
    const changed = [
      input("greet", "not_met"),
      input("verify", "met", null, "Confirmed the account number at 1:10."),
      input("solve", "partial", 8),
      input("upsell", "not_applicable"),
    ];
    expect(validateReview(def, changed, base)).toEqual({
      greet: "Say why you changed it",
      solve: "Say why you changed it",
    });
  });

  it("treats a blank comment as no reason", () => {
    const changed = [
      ...unchanged.slice(1),
      input("greet", "not_met", null, "   "),
    ];
    expect(validateReview(def, changed, base)).toEqual({
      greet: "Say why you changed it",
    });
  });

  it("asks for no reasons when there is nothing to compare with (blind calibration)", () => {
    const changed = [
      input("greet", "not_met"),
      input("verify", "met"),
      input("solve", "partial", 8),
      input("upsell", "not_applicable"),
    ];
    expect(validateReview(def, changed)).toEqual({});
  });

  it("reports a broken value before a missing reason", () => {
    const changed = [
      ...unchanged.slice(0, 2),
      input("solve", "partial", 10),
      unchanged[3]!,
    ];
    expect(validateReview(def, changed, base)).toEqual({
      solve: "Partial points must be more than 0 and less than 10",
    });
  });
});
