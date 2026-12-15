import { describe, expect, it } from "vitest";
import {
  categoryInfo,
  isDocumentCategory,
  promptTitle,
} from "@/lib/documents/categories";

describe("document categories", () => {
  it("recognises the four kinds", () => {
    expect(isDocumentCategory("sop")).toBe(true);
    expect(isDocumentCategory("hold_procedure")).toBe(true);
    expect(isDocumentCategory("price_list")).toBe(false);
    expect(isDocumentCategory(null)).toBe(false);
  });

  it("names scripts in the title the AI sees, and leaves SOPs as they are", () => {
    expect(promptTitle("Welcome v2", "opening_script")).toBe(
      "Opening script: Welcome v2",
    );
    expect(promptTitle("Refund policy", "sop")).toBe("Refund policy");
    expect(promptTitle("Odd", "unknown")).toBe("Odd");
  });

  it("falls back to SOP details", () => {
    expect(categoryInfo("closing_script").label).toBe("Closing script");
  });
});
