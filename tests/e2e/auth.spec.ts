import { expect, test } from "@playwright/test";

/**
 * Auth smoke tests that need no real Supabase account. Full sign-up → verify → onboarding
 * flows run when E2E_SUPABASE=1 against a seeded test project (see README).
 */
test.describe("auth pages", () => {
  test("login page renders Google and email options", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await expect(page.getByLabel("Work email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
  });

  test("signup validates input before contacting the server", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Full name").fill("N");
    await page.getByLabel("Work email").fill("not-an-email");
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter a valid email address")).toBeVisible();
    await expect(page.getByText("Use at least 10 characters")).toBeVisible();
  });

  test("forgot password never reveals whether an account exists", async ({ page }) => {
    test.skip(!process.env.E2E_SUPABASE, "needs a Supabase project");
    await page.goto("/forgot-password");
    await page.getByLabel("Work email").fill("nobody@example.com");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("If that email has an account");
  });

  test("protected routes redirect to login with next", async ({ page }) => {
    test.skip(!process.env.E2E_SUPABASE, "middleware only guards when Supabase is configured");
    await page.goto("/app/some-org/calls");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fsome-org%2Fcalls/);
  });
});
