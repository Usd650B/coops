import { describe, expect, it } from "vitest";
import { activeItem, breadcrumbFor } from "@/components/app/nav";

const at = (path: string) => `/app/acme${path}`;

describe("sidebar active item", () => {
  it("matches the dashboard only on its own path", () => {
    expect(activeItem(at(""), "acme")?.label).toBe("Dashboard");
    expect(activeItem(at("/calls"), "acme")?.label).toBe("All calls");
  });

  it("prefers the longest matching link", () => {
    expect(activeItem(at("/calls/upload"), "acme")?.label).toBe("Upload calls");
  });

  it("highlights a sub-page's parent", () => {
    expect(activeItem(at("/calls/3f2a"), "acme")?.label).toBe("All calls");
    expect(activeItem(at("/documents"), "acme")?.label).toBe("QA scorecards");
    expect(activeItem(at("/coaching/agents/7"), "acme")?.label).toBe(
      "Coaching",
    );
  });
});

describe("breadcrumb", () => {
  it("names the section and page", () => {
    expect(breadcrumbFor(at("/calls/upload"), "acme")).toEqual([
      { label: "Call auditing" },
      { label: "Upload calls" },
    ]);
  });

  it("links back to the parent of a detail page", () => {
    expect(breadcrumbFor(at("/calls/3f2a"), "acme")).toEqual([
      { label: "Call auditing" },
      { label: "All calls", href: "/app/acme/calls" },
      { label: "Call audit" },
    ]);
  });

  it("is empty for unknown paths", () => {
    expect(breadcrumbFor(at("/nowhere"), "acme")).toEqual([]);
  });
});
