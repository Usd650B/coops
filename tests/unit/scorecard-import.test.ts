import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  normalizeScorecard,
  parseCsv,
  scorecardFromRows,
} from "@/lib/scorecards/import";
import { definitionSchema, maxScore } from "@/lib/scorecards/definition";

describe("scorecard upload", () => {
  it("reads the downloadable template", () => {
    const csv = readFileSync(
      "public/templates/coops-scorecard-template.csv",
      "utf8",
    );
    const card = scorecardFromRows(parseCsv(csv));
    expect(card).not.toBeNull();
    const d = card!.definition;
    expect(definitionSchema.safeParse(d).success).toBe(true);
    expect(d.sections.map((s) => s.title)).toEqual([
      "Opening",
      "Understanding",
      "Resolution",
      "Courtesy",
      "Closing",
    ]);
    const all = d.sections.flatMap((s) => s.criteria);
    expect(all).toHaveLength(7);
    expect(maxScore(d)).toBe(70);
    expect(all.filter((c) => c.critical).map((c) => c.key)).toEqual([
      "verifies_the_customer_s_identity_before_discussing_the_a",
    ]);
    expect(all.find((c) => c.label.startsWith("Listens"))?.type).toBe("scale");
    expect(card!.passThreshold).toBe(80);
  });

  it("finds the header row below a title and accepts other column names", () => {
    const rows = [
      ["Acme QA form 2026"],
      [],
      ["Category", "Check", "Weight", "Auto-fail"],
      ["Greeting", "Says hello", "10%", "no"],
      ["", "Gives name", "5", ""],
      ["Compliance", "Reads the disclaimer", "20", "Yes"],
    ];
    const card = scorecardFromRows(rows)!;
    expect(card.definition.sections).toHaveLength(2);
    expect(card.definition.sections[0]!.criteria.map((c) => c.points)).toEqual([
      10, 5,
    ]);
    expect(card.definition.sections[1]!.criteria[0]!.critical).toBe(true);
  });

  it("returns null for sheets that aren't laid out as a scorecard", () => {
    expect(
      scorecardFromRows([
        ["Name", "Phone"],
        ["A", "1"],
      ]),
    ).toBeNull();
  });

  it("keeps keys unique and points within bounds", () => {
    const card = normalizeScorecard({
      pass_threshold: 250,
      sections: [
        {
          title: "",
          criteria: [
            { label: "Same check", points: 0 },
            { label: "Same check", points: 500 },
            { label: "x" },
          ],
        },
      ],
    })!;
    const c = card.definition.sections[0]!.criteria;
    expect(c.map((x) => x.key)).toEqual(["same_check", "same_check_2"]);
    expect(c.map((x) => x.points)).toEqual([1, 100]);
    expect(card.definition.sections[0]!.title).toBe("Checks");
    expect(card.passThreshold).toBe(80);
  });

  it("parses quoted CSV fields and semicolons", () => {
    expect(parseCsv('a;"b; c";"say ""hi"""\r\n1;2;3')).toEqual([
      ["a", "b; c", 'say "hi"'],
      ["1", "2", "3"],
    ]);
  });
});
