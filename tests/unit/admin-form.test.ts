import { describe, expect, it } from "vitest";
import { bool, friendlyDbError, num, str } from "@/lib/admin/form";

describe("admin form helpers", () => {
  it("reads trimmed strings, numbers and checkboxes", () => {
    const fd = new FormData();
    fd.set("a", "  hi ");
    fd.set("b", "   ");
    fd.set("n", "12.5");
    fd.set("bad", "abc");
    fd.set("c", "on");
    expect(str(fd, "a")).toBe("hi");
    expect(str(fd, "b")).toBeNull();
    expect(str(fd, "missing")).toBeNull();
    expect(num(fd, "n")).toBe(12.5);
    expect(num(fd, "bad")).toBeNull();
    expect(bool(fd, "c")).toBe(true);
    expect(bool(fd, "missing")).toBe(false);
  });

  it("maps consent and publishing constraints to editor messages", () => {
    expect(friendlyDbError('new row violates check constraint "ugc_publish_requires_consent"')).toBe("Confirm consent before publishing.");
    expect(friendlyDbError('violates check constraint "ugc_published_video_captions"')).toMatch(/captions/);
    expect(friendlyDbError("something else")).toBe("something else");
  });
});
