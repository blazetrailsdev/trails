import { describe, expect, it } from "vitest";
import { strategyClass } from "./helper.js";

describe("OmniAuth::Strategy (trails)", () => {
  it("keeps a nested option write out of the class defaults", () => {
    const klass = strategyClass();
    klass.option("clientOptions", { site: "a" });
    const strategy = new klass(null);
    (strategy.options.get("clientOptions") as { set(k: string, v: unknown): unknown }).set(
      "site",
      "b",
    );
    expect(
      (klass.defaultOptions().get("clientOptions") as { get(k: string): unknown }).get("site"),
    ).toBe("a");
  });

  it("keeps a nested option write on a dup out of the original", async () => {
    const klass = strategyClass();
    klass.option("clientOptions", { site: "a" });
    const strategy = new klass(null);
    const { rbObjDup } = await import("@blazetrails/ruby-compat/include");
    const copy = rbObjDup(strategy);
    (copy.options.get("clientOptions") as { set(k: string, v: unknown): unknown }).set("site", "b");
    expect((strategy.options.get("clientOptions") as { get(k: string): unknown }).get("site")).toBe(
      "a",
    );
  });

  it("refuses a binary javascript: URI as an origin and as an iframe redirect", () => {
    const strategy = new (strategyClass())(null);
    const uri = new TextEncoder().encode("javascript:alert(1)");
    expect(strategy.isSafeOrigin(uri)).toBe(false);
    expect(strategy.isAllowedRedirectUri(uri)).toBe(false);
  });
});
