import { describe, expect, it } from "vitest";
import { isTierKey, tierLabel, tierOf } from "@/lib/analytics/tiers";

describe("score tiers", () => {
  it("bands scores at 85, 70 and 50", () => {
    expect(tierOf(100)).toBe("excellent");
    expect(tierOf(85)).toBe("excellent");
    expect(tierOf(84.9)).toBe("good");
    expect(tierOf(70)).toBe("good");
    expect(tierOf(69.9)).toBe("review");
    expect(tierOf(50)).toBe("review");
    expect(tierOf(49.9)).toBe("poor");
    expect(tierOf(0)).toBe("poor");
  });
  it("has no tier without a score", () => {
    expect(tierOf(null)).toBeNull();
    expect(tierOf(undefined)).toBeNull();
    expect(tierOf(Number.NaN)).toBeNull();
  });
  it("labels and recognises tiers", () => {
    expect(tierLabel("review")).toBe("Needs review");
    expect(isTierKey("good")).toBe(true);
    expect(isTierKey("great")).toBe(false);
  });
});
