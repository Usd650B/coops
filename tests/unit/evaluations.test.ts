import { describe, expect, it } from "vitest";
import {
  DEFAULT_DIR,
  EVALUATION_TABS,
  NARROW_VIEWS,
  VIEW_TAB,
  evaluationListQuery,
  hasFilters,
  modelName,
  parseEvaluationListParams,
  sortChange,
  stateInfo,
} from "@/lib/evaluations/list-params";
import { dateLabeller, daySpanText } from "@/lib/dates";

const AGENT = "89ebc787-ce78-4599-8a3e-bd3a35a9719d";

describe("AI evaluations list parameters", () => {
  it("reads an empty query as the default view", () => {
    expect(parseEvaluationListParams({})).toEqual({
      view: "current",
      result: null,
      agent: null,
      scorecard: null,
      q: "",
      sort: "date",
      dir: "desc",
      page: 1,
      period: null,
    });
  });

  it("keeps only valid values", () => {
    const p = parseEvaluationListParams({
      view: "approved",
      result: "critical",
      agent: AGENT.toUpperCase(),
      scorecard: "not-a-uuid",
      q: `  ${"x".repeat(150)} `,
      sort: "score",
      page: "3",
      p: "7d",
    });
    expect(p).toMatchObject({
      view: "approved",
      result: "critical",
      agent: AGENT,
      scorecard: null,
      sort: "score",
      dir: DEFAULT_DIR.score,
      page: 3,
      period: "7d",
    });
    expect(p.q).toHaveLength(100);
    expect(
      parseEvaluationListParams({
        view: "everything",
        result: "great",
        sort: "length",
        dir: "up",
        page: "-2",
        p: "1y",
      }),
    ).toMatchObject({
      view: "current",
      result: null,
      sort: "date",
      dir: "desc",
      page: 1,
      period: null,
    });
  });

  it("writes short links that keep the period", () => {
    const p = parseEvaluationListParams({ p: "90d", page: "4" });
    expect(evaluationListQuery(p)).toBe("p=90d&page=4");
    // Changing the view (or a filter) goes back to the first page.
    expect(evaluationListQuery(p, { view: "disputed" })).toBe(
      "p=90d&view=disputed",
    );
    expect(evaluationListQuery(p, { page: 5 })).toBe("p=90d&page=5");
    expect(
      evaluationListQuery(parseEvaluationListParams({}), {
        q: "abc",
        result: "failed",
        agent: AGENT,
        sort: "score",
        dir: "asc",
      }),
    ).toBe(`q=abc&result=failed&agent=${AGENT}&sort=score`);
  });

  it("flips the direction of the sorted column and starts others fresh", () => {
    const p = parseEvaluationListParams({ sort: "score", page: "2" });
    expect(sortChange(p, "score")).toEqual({
      sort: "score",
      dir: "desc",
      page: 1,
    });
    expect(sortChange(p, "agent")).toEqual({
      sort: "agent",
      dir: "asc",
      page: 1,
    });
  });

  it("counts search and filters, not the view or sort", () => {
    expect(hasFilters(parseEvaluationListParams({ view: "earlier" }))).toBe(
      false,
    );
    expect(hasFilters(parseEvaluationListParams({ result: "passed" }))).toBe(
      true,
    );
  });

  it("puts every narrower view under one of the tabs", () => {
    const tabs = new Set(EVALUATION_TABS.map((t) => t.key));
    for (const [view, tab] of Object.entries(VIEW_TAB))
      expect(tabs.has(tab), view).toBe(true);
    for (const view of Object.keys(NARROW_VIEWS))
      expect(tabs.has(VIEW_TAB[view as keyof typeof VIEW_TAB])).toBe(true);
  });
});

describe("AI evaluation states", () => {
  const row = { changes: 0, unsure: 0, open_disputes: 0 };

  it("says what happened to each evaluation", () => {
    expect(stateInfo({ ...row, state: "ai" })).toEqual({
      label: "AI result",
      detail: "Not reviewed",
      tone: "neutral",
    });
    expect(stateInfo({ ...row, state: "approved" }).label).toBe("Approved");
    expect(stateInfo({ ...row, state: "adjusted", changes: 1 }).detail).toBe(
      "1 criterion changed by the reviewer",
    );
    expect(stateInfo({ ...row, state: "adjusted", changes: 3 }).detail).toBe(
      "3 criteria changed by the reviewer",
    );
    expect(stateInfo({ ...row, state: "needs_review", unsure: 2 })).toEqual({
      label: "AI unsure",
      detail: "2 criteria to check",
      tone: "review",
    });
    expect(stateInfo({ ...row, state: "needs_review" }).detail).toBe(
      "Waiting for a reviewer",
    );
    expect(
      stateInfo({ ...row, state: "disputed", open_disputes: 2 }),
    ).toMatchObject({ label: "Disputed", detail: "2 open disputes" });
    expect(stateInfo({ ...row, state: "superseded" }).tone).toBe("muted");
    expect(stateInfo({ ...row, state: "not_applied" }).detail).toBe(
      "The reviewer's result was kept",
    );
  });

  it("names the model without its release date", () => {
    expect(modelName("claude-sonnet-4-5-20250929")).toBe("claude-sonnet-4-5");
    expect(modelName("claude-opus-5-5")).toBe("claude-opus-5-5");
    expect(modelName(null)).toBeNull();
  });
});

describe("date labels", () => {
  it("shows dates in the organization's time zone", () => {
    const label = dateLabeller(
      "Africa/Nairobi",
      new Date("2026-06-01T00:00:00Z"),
    );
    // 21:30 UTC is 00:30 the next day in Nairobi (UTC+3).
    expect(label("2026-12-11T21:30:00Z")).toEqual({
      stamp: "2026-12-12 00:30",
      date: "12 Dec, 00:30",
    });
    // Another year shows the year instead of the time.
    expect(label("2025-03-02T08:00:00Z").date).toBe("2 Mar 2025");
  });

  it("writes a span of days ending the day before its end", () => {
    const span = daySpanText("Africa/Dar_es_Salaam");
    expect(span("2026-11-12T21:00:00Z", "2026-12-12T21:00:00Z")).toBe(
      "13 Nov – 12 Dec 2026",
    );
  });
});
