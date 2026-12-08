import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  loginSchema,
  passwordSchema,
  resetPasswordSchema,
  safeNext,
  signupSchema,
} from "@/lib/validation/auth";

describe("safeNext", () => {
  it.each([
    ["/app/acme", "/app/acme"],
    ["/invite/abc?x=1", "/invite/abc?x=1"],
  ])("allows relative path %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "app",
    "/app\r\nSet-Cookie: x=1",
    "",
    null,
    undefined,
  ])("rejects unsafe value %s", (input) => {
    expect(safeNext(input as string | null | undefined)).toBe("/app");
  });

  it("uses the provided fallback", () => {
    expect(safeNext("//x", "/onboarding")).toBe("/onboarding");
  });
});

describe("password rules", () => {
  it("requires length, a letter and a number", () => {
    expect(passwordSchema.safeParse("short1").success).toBe(false);
    expect(passwordSchema.safeParse("allletterslong").success).toBe(false);
    expect(passwordSchema.safeParse("1234567890").success).toBe(false);
    expect(passwordSchema.safeParse("karibu2026coops").success).toBe(true);
  });
});

describe("auth schemas", () => {
  it("normalises email case and whitespace", () => {
    const r = loginSchema.parse({ email: "  Neema@Bank.CO.TZ ", password: "x" });
    expect(r.email).toBe("neema@bank.co.tz");
  });

  it("validates signup", () => {
    expect(signupSchema.safeParse({ fullName: "Neema Mushi", email: "n@b.tz", password: "karibu2026coops" }).success).toBe(true);
    expect(signupSchema.safeParse({ fullName: "N", email: "n@b.tz", password: "karibu2026coops" }).success).toBe(false);
  });

  it("requires matching reset passwords", () => {
    expect(resetPasswordSchema.safeParse({ password: "karibu2026coops", confirm: "different2026x" }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ password: "karibu2026coops", confirm: "karibu2026coops" }).success).toBe(true);
  });

  it("refuses reusing the current password", () => {
    const r = changePasswordSchema.safeParse({ currentPassword: "karibu2026coops", password: "karibu2026coops", confirm: "karibu2026coops" });
    expect(r.success).toBe(false);
  });
});
