import { describe, expect, it } from "vitest";
import { Country, CountryInfo } from "../lib/index.js";

describe("TCCountry", () => {
  it("=~ operator matches against code", () => {
    const c = new Country(new CountryInfo("GB", "Britain (UK)", []));
    expect(c.matchOperator(/^GB$/)).toBe(0);
    expect(c.matchOperator(/B/)).toBe(1);
  });

  it("=~ operator returns nil when regexp does not match", () => {
    const c = new Country(new CountryInfo("GB", "Britain (UK)", []));
    expect(c.matchOperator(/US/)).toBeNull();
  });
});
