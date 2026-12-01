import { describe, expect, it } from "vitest";
import { Ratios } from "../lib/ratios.js";

describe("GearedPagination::RatiosTest", () => {
  it("single limit", () => {
    const limits = new Ratios(10);

    expect(limits.get(1)).toBe(10);
    expect(limits.get(2)).toBe(10);
  });

  it("range of limits", () => {
    const limits = new Ratios([10, 25, 100]);

    expect(limits.get(1)).toBe(10);
    expect(limits.get(2)).toBe(25);
    expect(limits.get(3)).toBe(100);
    expect(limits.get(4)).toBe(100);
  });

  it("default limits", () => {
    const limits = new Ratios();

    expect(limits.get(1)).toBe(Ratios.DEFAULTS[0]);
    expect(limits.get(99)).toBe(Ratios.DEFAULTS.at(-1));
  });

  it("cache key", () => {
    expect(new Ratios([1, 2, 3]).cacheKey()).toBe("1-2-3");
  });
});
