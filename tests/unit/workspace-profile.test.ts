import { describe, expect, it } from "vitest";
import {
  languageLabels,
  primaryGoalLabel,
  profileColumns,
  profileInput,
  workspaceProfileSchema,
} from "@/lib/validation/org";

function form(entries: [string, string][]) {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
}

const complete: [string, string][] = [
  ["agentCount", "40"],
  ["qaAnalystCount", "3"],
  ["supervisorCount", ""],
  ["callLanguages", "sw"],
  ["callLanguages", "en"],
  ["callSource", "upload"],
  ["qaCoverage", "under_2"],
  ["primaryGoal", "compliance"],
  ["contactRole", "  Head of CX  "],
];

describe("workspace profile from onboarding", () => {
  it("keeps every ticked language, not just the last one", () => {
    expect(profileInput(form(complete)).callLanguages).toEqual(["sw", "en"]);
  });

  it("accepts a complete answer and maps it to columns", () => {
    const parsed = workspaceProfileSchema.parse(profileInput(form(complete)));
    expect(profileColumns(parsed)).toEqual({
      agent_count: 40,
      qa_analyst_count: 3,
      supervisor_count: null,
      call_languages: ["sw", "en"],
      call_source: "upload",
      qa_coverage: "under_2",
      primary_goal: "compliance",
      contact_role: "Head of CX",
    });
  });

  it("asks for the team sizes and at least one language", () => {
    const r = workspaceProfileSchema.safeParse(
      profileInput(
        form(
          complete.filter(
            ([k]) => !["agentCount", "callLanguages"].includes(k),
          ),
        ),
      ),
    );
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path.join("."));
    expect(paths).toContain("agentCount");
    expect(paths).toContain("callLanguages");
  });

  it("rejects negative or fractional headcounts and unknown options", () => {
    for (const [k, v] of [
      ["agentCount", "-1"],
      ["qaAnalystCount", "2.5"],
      ["callSource", "fax"],
    ] as const) {
      const entries = complete.map(
        ([a, b]) => [a, a === k ? v : b] as [string, string],
      );
      expect(
        workspaceProfileSchema.safeParse(profileInput(form(entries))).success,
      ).toBe(false);
    }
  });

  it("labels answers for the admin list", () => {
    expect(languageLabels(["sw", "sheng", "nope"])).toEqual([
      "Kiswahili",
      "Sheng",
    ]);
    expect(primaryGoalLabel("coaching")).toBe("Coach agents faster");
    expect(primaryGoalLabel(null)).toBeNull();
  });
});
