import { describe, expect, it } from "vitest";
import { EoTime } from "../lib/et-orbi.js";

describe("EoTime#inc", () => {
  it("answers a copy for nil, which responds to #to_f", () => {
    const ot = new EoTime(100, "UTC");

    expect(ot.plus(null).seconds).toBe(100);
    expect(ot.minus(null).seconds).toBe(100);
    expect(ot.plus(null)).not.toBe(ot);
  });
});
