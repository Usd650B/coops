import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let source: string | null = null;
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: source === null ? null : { source },
          }),
        }),
      }),
    }),
  }),
}));

import { autoAuditsAfterPreparing } from "@/lib/grading/grade";

describe("audit after preparing", () => {
  beforeEach(() => {
    source = null;
  });

  it("waits for the Audit button on uploaded calls", async () => {
    source = "upload";
    expect(await autoAuditsAfterPreparing("c1")).toBe(false);
  });

  it("audits phone-system calls straight away", async () => {
    for (const s of ["amazon_connect", "genesys", "api"]) {
      source = s;
      expect(await autoAuditsAfterPreparing("c1")).toBe(true);
    }
  });

  it("does nothing for a call that no longer exists", async () => {
    expect(await autoAuditsAfterPreparing("c1")).toBe(false);
  });
});
