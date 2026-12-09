import { describe, expect, it } from "vitest";
import { summarizeBulkAction } from "./bulkSummary";

describe("summarizeBulkAction", () => {
  it("reports a full success", () => {
    expect(summarizeBulkAction(3, [])).toEqual({
      allOk: true,
      ok: 3,
      failed: 0,
      servers: "",
    });
  });

  it("names the failed servers up to three", () => {
    expect(summarizeBulkAction(4, ["a", "b"])).toEqual({
      allOk: false,
      ok: 2,
      failed: 2,
      servers: "a, b",
    });
  });

  it("truncates the failed server names after three", () => {
    expect(summarizeBulkAction(5, ["a", "b", "c", "d"]).servers).toBe(
      "a, b, c, …",
    );
  });
});
