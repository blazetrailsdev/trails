import { describe, it, expect } from "vitest";
import { Uncountables } from "../lib/inflector/inflections.js";

describe("Uncountables (trails)", () => {
  it("to_s renders the members like Array#to_s", () => {
    expect(String(new Uncountables().add(["fish", "rice"]))).toBe('["fish", "rice"]');
  });

  it("downcases in add, not at the call site", () => {
    const uncountables = new Uncountables().add(["Equipment", ["Rice", "MONEY"]]);
    expect([...uncountables]).toEqual(["equipment", "rice", "money"]);
  });

  it("matches on a word boundary, so a trailing occurrence counts", () => {
    const uncountables = new Uncountables().add(["ors"]);
    expect(uncountables.isUncountable("ors")).toBe(true);
    expect(uncountables.isUncountable("the ors")).toBe(true);
    expect(uncountables.isUncountable("sponsors")).toBe(false);
  });

  it("matches case-insensitively without the caller downcasing", () => {
    const uncountables = new Uncountables().add(["fish"]);
    expect(uncountables.isUncountable("FISH")).toBe(true);
  });

  it("delete takes the entry as given and drops its regex too", () => {
    const uncountables = new Uncountables().add(["fish", "fish"]);
    uncountables.delete("fish");
    expect([...uncountables]).toEqual([]);
    expect(uncountables.isUncountable("fish")).toBe(false);
  });

  it("delete is case-sensitive, as Array#delete is", () => {
    const uncountables = new Uncountables().add(["fish"]);
    uncountables.delete("Fish");
    expect([...uncountables]).toEqual(["fish"]);
  });

  it("== compares members against an Array or another Uncountables", () => {
    const a = new Uncountables().add(["x"]);
    const b = new Uncountables().add(["x"]);
    expect(a.equals(["x"])).toBe(true);
    expect(a.equals(b)).toBe(true);
    expect(a.equals(a)).toBe(true);
    expect(a.equals(new Uncountables().add(["y"]))).toBe(false);
  });

  it("<< downcases and appends one word", () => {
    const uncountables = new Uncountables().append("Fish");
    expect(uncountables.toA()).toEqual(["fish"]);
    expect(uncountables.isUncountable("fish")).toBe(true);
  });
});
