import { describe, expect, it } from "vitest";
import {
  actionOverdue,
  coachingEffect,
  effectSummary,
  inRecordView,
  parseRecordView,
  recordState,
} from "@/lib/coaching/records";
import { addDays, localDay } from "@/lib/dates";

const today = "2026-12-12";

describe("coaching record state", () => {
  it("shows a planned session as overdue only once its day has passed", () => {
    const on = recordState({
      status: "planned",
      scheduledFor: today,
      actions: [],
      today,
    });
    expect(on).toMatchObject({
      label: "Planned",
      tone: "review",
      open: true,
      overdue: false,
      due: today,
    });
    const past = recordState({
      status: "planned",
      scheduledFor: "2026-12-11",
      actions: [],
      today,
    });
    expect(past).toMatchObject({
      label: "Overdue",
      tone: "alert",
      overdue: true,
    });
    expect(
      recordState({ status: "planned", scheduledFor: null, actions: [], today })
        .label,
    ).toBe("Planned");
  });

  it("keeps a completed session open while actions are open, due on the earliest", () => {
    const s = recordState({
      status: "completed",
      scheduledFor: "2026-12-01",
      actions: [
        { status: "open", dueOn: "2026-12-20" },
        { status: "open", dueOn: "2026-12-15" },
        { status: "done", dueOn: "2026-12-01" },
        { status: "open", dueOn: null },
      ],
      today,
    });
    expect(s).toMatchObject({
      label: "3 actions open",
      open: true,
      due: "2026-12-15",
      overdue: false,
    });
    const late = recordState({
      status: "completed",
      scheduledFor: null,
      actions: [{ status: "open", dueOn: "2026-12-10" }],
      today,
    });
    expect(late).toMatchObject({
      label: "Action overdue",
      tone: "alert",
      overdue: true,
    });
  });

  it("closes a completed session once its actions are closed, and files records by list", () => {
    const done = recordState({
      status: "completed",
      scheduledFor: null,
      actions: [{ status: "cancelled", dueOn: "2026-12-01" }],
      today,
    });
    expect(done).toMatchObject({
      label: "Completed",
      tone: "pass",
      open: false,
      due: null,
    });
    const cancelled = recordState({
      status: "cancelled",
      scheduledFor: "2026-12-01",
      actions: [],
      today,
    });
    expect(cancelled.label).toBe("Cancelled");
    expect(inRecordView(done, "completed")).toBe(true);
    expect(inRecordView(done, "open")).toBe(false);
    expect(inRecordView(cancelled, "completed")).toBe(false);
    expect(inRecordView(cancelled, "all")).toBe(true);
    expect(parseRecordView("completed")).toBe("completed");
    expect(parseRecordView("bogus")).toBe("open");
    expect(parseRecordView(undefined)).toBe("open");
  });

  it("marks open actions overdue after their due day", () => {
    expect(actionOverdue({ status: "open", dueOn: "2026-12-11" }, today)).toBe(
      true,
    );
    expect(actionOverdue({ status: "open", dueOn: today }, today)).toBe(false);
    expect(actionOverdue({ status: "done", dueOn: "2026-12-01" }, today)).toBe(
      false,
    );
    expect(actionOverdue({ status: "open", dueOn: null }, today)).toBe(false);
  });
});

describe("before and after coaching", () => {
  const sums = {
    before_calls: 4,
    before_score_sum: "260",
    before_applicable: 4,
    before_met: 1,
    after_calls: "5",
    after_score_sum: 400,
    after_applicable: 5,
    after_met: 4,
  };

  it("waits for the session and for enough calls on both sides", () => {
    expect(coachingEffect(sums, { completed: false, hasFocus: true })).toEqual({
      kind: "pending",
    });
    expect(coachingEffect(null, { completed: true, hasFocus: true })).toEqual({
      kind: "too_few",
      beforeCalls: 0,
      afterCalls: 0,
    });
    const few = coachingEffect(
      { ...sums, after_calls: 2 },
      { completed: true, hasFocus: true },
    );
    expect(effectSummary(few)).toMatchObject({
      value: "Waiting for calls",
      detail: "2 of 3 audited calls since",
    });
    const before = coachingEffect(
      { ...sums, before_calls: 1 },
      { completed: true, hasFocus: true },
    );
    expect(effectSummary(before).value).toBe("Too few calls before");
  });

  it("leads with the focus criteria, and falls back to the QA score", () => {
    const e = coachingEffect(sums, { completed: true, hasFocus: true });
    expect(e).toMatchObject({
      kind: "measured",
      basis: "focus",
      focus: { before: 25, after: 80, change: 55 },
      score: { before: 65, after: 80, change: 15 },
    });
    expect(effectSummary(e)).toMatchObject({
      value: "+55 pts",
      detail: "Focus criteria met 25% → 80%",
      tone: "up",
    });
    const noFocus = coachingEffect(sums, { completed: true, hasFocus: false });
    expect(effectSummary(noFocus)).toMatchObject({
      value: "+15 pts",
      detail: "QA score 65% → 80%",
    });
    const rarelyScored = coachingEffect(
      { ...sums, after_applicable: 2 },
      { completed: true, hasFocus: true },
    );
    expect(rarelyScored).toMatchObject({ basis: "score", focus: null });
  });

  it("takes the change from the shown whole numbers, and words a fall and no change", () => {
    // 66.4 → 66.6 rounds to 66 → 67: the change shown is the difference of the figures shown.
    const e = coachingEffect(
      {
        ...sums,
        before_calls: 5,
        before_score_sum: 332,
        after_calls: 5,
        after_score_sum: 333,
      },
      { completed: true, hasFocus: false },
    );
    expect(effectSummary(e)).toMatchObject({
      value: "+1 pt",
      detail: "QA score 66% → 67%",
    });
    const down = coachingEffect(
      { ...sums, after_score_sum: 300 },
      { completed: true, hasFocus: false },
    );
    expect(effectSummary(down)).toMatchObject({
      value: "−5 pts",
      tone: "down",
    });
    const flat = coachingEffect(
      { ...sums, after_score_sum: 325 },
      { completed: true, hasFocus: false },
    );
    expect(effectSummary(flat)).toMatchObject({
      value: "No change",
      tone: "flat",
    });
  });
});

describe("calendar days", () => {
  it("gives the day in a time zone and moves days across months", () => {
    const at = new Date("2026-12-11T22:30:00Z");
    expect(localDay("Africa/Nairobi", at)).toBe("2026-12-12");
    expect(localDay("UTC", at)).toBe("2026-12-11");
    expect(addDays("2026-12-25", 14)).toBe("2027-01-08");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
