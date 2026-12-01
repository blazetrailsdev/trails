import { describe, expect, it } from "vitest";
import { ratchet } from "./boot-graph/marks.js";

describe("boot-graph marks", () => {
  const committed = { largestCycle: 34, "/range": 75 };

  it("reports a rise and holds the mark", () => {
    const { marks, rises } = ratchet(committed, { largestCycle: 35, "/range": 75 });
    expect(rises).toEqual(["largestCycle: 34 → 35"]);
    expect(marks).toEqual(committed);
  });

  it("lowers a mark on a fall", () => {
    const { marks, rises } = ratchet(committed, { largestCycle: 34, "/range": 60 });
    expect(rises).toEqual([]);
    expect(marks).toEqual({ largestCycle: 34, "/range": 60 });
  });

  it("seeds a mark that has no committed value", () => {
    expect(ratchet({}, { "/hash": 75 })).toEqual({ marks: { "/hash": 75 }, rises: [] });
  });
});
