import { describe, expect, it } from "vitest";
import { rbHash } from "@blazetrails/ruby-compat";
import { TimezoneOffset } from "../lib/index.js";

describe("TCTimezoneOffset", () => {
  it("base utc offset", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(-3600, 3600, "TEST2");

    expect(o1.baseUtcOffset).toBe(18000);
    expect(o2.baseUtcOffset).toBe(-3600);
  });

  it("utc offset", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(-3600, 3600, "TEST2");

    expect(o1.utcOffset).toBe(18000);
    expect(o2.utcOffset).toBe(-3600);
  });

  it("std offset", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(-3600, 3600, "TEST2");

    expect(o1.stdOffset).toBe(0);
    expect(o2.stdOffset).toBe(3600);
  });

  it("observed utc offset", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(-3600, 3600, "TEST2");

    expect(o1.observedUtcOffset).toBe(18000);
    expect(o2.observedUtcOffset).toBe(0);
  });

  it("utc total offset", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(-3600, 3600, "TEST2");

    expect(o1.utcTotalOffset).toBe(18000);
    expect(o2.utcTotalOffset).toBe(0);
  });

  it("abbreviation", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(-3600, 3600, "TEST2");

    expect(o1.abbreviation).toBe("TEST");
    expect(o2.abbreviation).toBe("TEST2");
  });

  // PERMANENT-SKIP: docs/porting/strings.md § "Ruby Strings are JS string primitives (no mutable String carrier)"
  it.skip("abbreviation frozen", () => {
    const abbreviation = "TEST";
    expect(Object.isFrozen(abbreviation)).toBe(false);
    const o = new TimezoneOffset(18000, 0, abbreviation);
    expect(o.abbreviation).toBe(abbreviation);
    expect(Object.isFrozen(o.abbreviation)).toBe(true);
  });

  it("abbr", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(-3600, 3600, "TEST2");

    expect(o1.abbr).toBe("TEST");
    expect(o2.abbr).toBe("TEST2");
  });

  // PERMANENT-SKIP: docs/porting/strings.md § "Ruby Strings are JS string primitives (no mutable String carrier)"
  it.skip("abbr frozen", () => {
    const abbreviation = "TEST";
    expect(Object.isFrozen(abbreviation)).toBe(false);
    const o = new TimezoneOffset(18000, 0, abbreviation);
    expect(o.abbr).toBe(abbreviation);
    expect(Object.isFrozen(o.abbr)).toBe(true);
  });

  it("dst", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(-3600, 3600, "TEST2");

    expect(o1.isDst()).toBe(false);
    expect(o2.isDst()).toBe(true);
  });

  it("equality", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(18000, 0, "TEST");
    const o3 = new TimezoneOffset(18001, 0, "TEST");
    const o4 = new TimezoneOffset(18000, 1, "TEST");
    const o5 = new TimezoneOffset(18000, 0, "TEST2");

    expect(o1.equals(o1)).toBe(true);
    expect(o1.equals(o2)).toBe(true);
    expect(o1.equals(o3)).toBe(false);
    expect(o1.equals(o4)).toBe(false);
    expect(o1.equals(o5)).toBe(false);
    expect(o1.equals(new Object())).toBe(false);
  });

  it("eql", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(18000, 0, "TEST");
    const o3 = new TimezoneOffset(18001, 0, "TEST");
    const o4 = new TimezoneOffset(18000, 1, "TEST");
    const o5 = new TimezoneOffset(18000, 0, "TEST2");

    expect(o1.eql(o1)).toBe(true);
    expect(o1.eql(o2)).toBe(true);
    expect(o1.eql(o3)).toBe(false);
    expect(o1.eql(o4)).toBe(false);
    expect(o1.eql(o5)).toBe(false);
    expect(o1.eql(new Object())).toBe(false);
  });

  it("hash", () => {
    const o1 = new TimezoneOffset(18000, 0, "TEST");
    const o2 = new TimezoneOffset(-3600, 3600, "TEST2");

    expect(o1.hash()).toBe(rbHash([18000, 0, "TEST"]));
    expect(o2.hash()).toBe(rbHash([-3600, 3600, "TEST2"]));
  });

  it("inspect", () => {
    const o = new TimezoneOffset(18000, 0, "TEST");
    expect(o.inspect()).toBe(
      "#<TZInfo::TimezoneOffset: @base_utc_offset=18000, @std_offset=0, @abbreviation=TEST>",
    );
  });
});
