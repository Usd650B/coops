import { describe, expect, it } from "vitest";
import { activeItem, breadcrumbFor, NAV_SECTIONS } from "@/components/app/nav";

const at = (path: string) => `/app/acme${path}`;

describe("sidebar", () => {
  it("has the seven pages, in three groups", () => {
    expect(
      NAV_SECTIONS.map((s) => [s.title, s.items.map((i) => i.label)]),
    ).toEqual([
      ["Operations", ["Overview", "Audit pipeline", "Call library"]],
      ["Intelligence", ["Leaderboard", "QA reports"]],
      ["Governance", ["Scorecard & SOPs", "Settings"]],
    ]);
  });
});

describe("sidebar active item", () => {
  it("matches the overview only on its own path", () => {
    expect(activeItem(at(""), "acme")?.label).toBe("Overview");
    expect(activeItem(at("/calls"), "acme")?.label).toBe("Call library");
  });

  it("prefers the longest matching link", () => {
    expect(activeItem(at("/calls/upload"), "acme")?.label).toBe(
      "Audit pipeline",
    );
  });

  it("highlights a sub-page's parent", () => {
    expect(activeItem(at("/calls/3f2a"), "acme")?.label).toBe("Call library");
    expect(activeItem(at("/scorecards/9"), "acme")?.label).toBe(
      "Scorecard & SOPs",
    );
    expect(activeItem(at("/documents"), "acme")?.label).toBe(
      "Scorecard & SOPs",
    );
    expect(activeItem(at("/settings/billing"), "acme")?.label).toBe("Settings");
  });
});

describe("breadcrumb", () => {
  it("names the section and page", () => {
    expect(breadcrumbFor(at("/calls/upload"), "acme")).toEqual([
      { label: "Operations" },
      { label: "Audit pipeline" },
    ]);
  });

  it("links back to the parent of a detail page", () => {
    expect(breadcrumbFor(at("/calls/3f2a"), "acme")).toEqual([
      { label: "Operations" },
      { label: "Call library", href: "/app/acme/calls" },
      { label: "Call audit" },
    ]);
    expect(breadcrumbFor(at("/settings/members"), "acme")).toEqual([
      { label: "Governance" },
      { label: "Settings", href: "/app/acme/settings" },
      { label: "Team members" },
    ]);
  });

  it("is empty for unknown paths", () => {
    expect(breadcrumbFor(at("/nowhere"), "acme")).toEqual([]);
  });
});
