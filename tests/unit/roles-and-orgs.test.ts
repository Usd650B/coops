import { describe, expect, it } from "vitest";
import { assignableRoles, ROLE_LABELS, can, ROLES } from "@/lib/orgs/roles";
import { hashToken, newInviteToken } from "@/lib/orgs/tokens";
import { createOrgSchema, inviteSchema } from "@/lib/validation/org";

describe("role permissions (UI mirror of RLS)", () => {
  it("only owners manage billing and delete orgs", () => {
    for (const role of ROLES) {
      expect(can(role, "billing.manage")).toBe(role === "owner");
      expect(can(role, "org.delete")).toBe(role === "owner");
    }
  });

  it("agents cannot see all calls or upload", () => {
    expect(can("agent", "calls.view_all")).toBe(false);
    expect(can("agent", "calls.upload")).toBe(false);
    expect(can("agent", "disputes.raise")).toBe(true);
  });

  it("viewers are read-only", () => {
    expect(can("viewer", "calls.upload")).toBe(false);
    expect(can("viewer", "members.manage")).toBe(false);
    expect(can("viewer", "calls.view_all")).toBe(true);
  });

  it("no role means no permission", () => {
    expect(can(null, "calls.view_all")).toBe(false);
  });

  it("only Admin and QA analyst can be assigned", () => {
    expect(assignableRoles("owner")).toEqual(["admin", "qa_lead"]);
    expect(assignableRoles("admin")).toEqual(["admin", "qa_lead"]);
    expect(assignableRoles("qa_lead")).toEqual([]);
    expect(assignableRoles("supervisor")).toEqual([]);
  });

  it("shows the owner as an Admin and qa_lead as QA analyst", () => {
    expect(ROLE_LABELS.owner).toBe("Admin");
    expect(ROLE_LABELS.qa_lead).toBe("QA analyst");
  });

  it("QA analysts can upload, manage documents and score, but not billing", () => {
    expect(can("qa_lead", "calls.upload")).toBe(true);
    expect(can("qa_lead", "documents.manage")).toBe(true);
    expect(can("qa_lead", "reviews.score")).toBe(true);
    expect(can("qa_lead", "billing.view")).toBe(false);
    expect(can("admin", "billing.manage")).toBe(false);
    expect(can("owner", "billing.manage")).toBe(true);
  });
});

describe("invite tokens", () => {
  it("are random, URL-safe and only the hash is stored", () => {
    const a = newInviteToken();
    const b = newInviteToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.hash).toBe(hashToken(a.token));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("org validation", () => {
  it("parses onboarding form data", () => {
    const r = createOrgSchema.parse({
      name: " Mwanga Bank ",
      industry: "bank",
      country: "tz",
      expectedMonthlyCalls: "5000",
    });
    expect(r).toEqual({
      name: "Mwanga Bank",
      industry: "bank",
      country: "TZ",
      expectedMonthlyCalls: 5000,
    });
  });

  it("maps 'Other' country to ZZ", () => {
    expect(
      createOrgSchema.parse({
        name: "Org",
        industry: "other",
        country: "OTHER",
        expectedMonthlyCalls: 0,
      }).country,
    ).toBe("ZZ");
  });

  it("splits, dedupes and validates invite emails; never allows owner", () => {
    const orgId = "6f1c2a8e-3b0d-4b8e-9a51-2a7d4c1e9f00";
    const r = inviteSchema.parse({
      orgId,
      emails: "A@x.tz, a@x.tz\nb@x.tz;",
      role: "qa_lead",
    });
    expect(r.emails).toEqual(["a@x.tz", "b@x.tz"]);
    expect(
      inviteSchema.safeParse({ orgId, emails: "a@x.tz", role: "owner" })
        .success,
    ).toBe(false);
    expect(
      inviteSchema.safeParse({ orgId, emails: "a@x.tz", role: "agent" })
        .success,
    ).toBe(false);
    expect(
      inviteSchema.safeParse({ orgId, emails: "not-an-email", role: "admin" })
        .success,
    ).toBe(false);
  });
});
