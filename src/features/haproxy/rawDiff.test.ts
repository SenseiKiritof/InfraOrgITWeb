import { describe, expect, it } from "vitest";
import { diffRawLines } from "./rawDiff";

describe("diffRawLines", () => {
  it("returns no diff for identical input", () => {
    const lines = diffRawLines("global\n  daemon", "global\n  daemon");
    expect(lines.every((line) => line.type === "same")).toBe(true);
    expect(lines.map((line) => line.text)).toEqual(["global", "  daemon"]);
  });

  it("marks an added line", () => {
    const lines = diffRawLines("global", "global\ndefaults");
    expect(lines).toEqual([
      { type: "same", text: "global" },
      { type: "add", text: "defaults" },
    ]);
  });

  it("marks a removed line", () => {
    const lines = diffRawLines("global\ndefaults", "global");
    expect(lines).toEqual([
      { type: "same", text: "global" },
      { type: "remove", text: "defaults" },
    ]);
  });

  it("marks a changed line as remove plus add", () => {
    const lines = diffRawLines("global\na", "global\nb");
    expect(lines).toEqual([
      { type: "same", text: "global" },
      { type: "remove", text: "a" },
      { type: "add", text: "b" },
    ]);
  });
});
