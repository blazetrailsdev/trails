import { describe, expect, it } from "vitest";
import { PortionAtOffset } from "../lib/portions/portion-at-offset.js";
import { Ratios } from "../lib/ratios.js";

const DEFAULTS = Ratios.DEFAULTS;
const sumTimes = (n: number): number => {
  let sum = 0;
  for (let index = 0; index < n; index++) sum += DEFAULTS[index] ?? DEFAULTS.at(-1)!;
  return sum;
};

function cacheKey({ page, perPage }: { page: number; perPage: number | number[] }): string {
  return new PortionAtOffset({ pageNumber: page, perPage: new Ratios(perPage) }).cacheKey();
}

describe("GearedPagination::PortionAtOffsetTest", () => {
  it("offset", () => {
    expect(new PortionAtOffset({ pageNumber: 1 }).offset()).toBe(0);
    expect(new PortionAtOffset({ pageNumber: 2 }).offset()).toBe(DEFAULTS[0]);
    expect(new PortionAtOffset({ pageNumber: 3 }).offset()).toBe(DEFAULTS[0] + DEFAULTS[1]);
    expect(new PortionAtOffset({ pageNumber: 5 }).offset()).toBe(sumTimes(4));
    expect(new PortionAtOffset({ pageNumber: 6 }).offset()).toBe(sumTimes(5));
    expect(new PortionAtOffset({ pageNumber: 10 }).offset()).toBe(sumTimes(9));
  });

  it("limit", () => {
    expect(new PortionAtOffset({ pageNumber: 1 }).limit()).toBe(DEFAULTS[0]);
    expect(new PortionAtOffset({ pageNumber: 2 }).limit()).toBe(DEFAULTS[1]);
  });

  it("next param", () => {
    expect(new PortionAtOffset({ pageNumber: 1 }).nextParam()).toBe(2);
    expect(new PortionAtOffset({ pageNumber: 2 }).nextParam()).toBe(3);
    expect(new PortionAtOffset({ pageNumber: 3 }).nextParam()).toBe(4);
  });

  it("cache key changes according to current page and gearing", () => {
    expect(cacheKey({ page: 2, perPage: 3 })).toBe("2:3");
    expect(cacheKey({ page: 2, perPage: [1, 3] })).toBe("2:1-3");
    expect(cacheKey({ page: 2, perPage: [2, 3] })).toBe("2:2-3");
  });
});
