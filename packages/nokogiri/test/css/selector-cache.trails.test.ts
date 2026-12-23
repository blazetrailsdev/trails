import { describe, expect, it } from "vitest";
import { SelectorCache } from "../../lib/css/selector-cache.js";
import { XPathVisitor } from "../../lib/css/xpath-visitor.js";

const key = (selector: string, options: ConstructorParameters<typeof XPathVisitor>[0] = {}) =>
  SelectorCache.key({ selector, visitor: new XPathVisitor(options) });

describe("Nokogiri::CSS::SelectorCache", () => {
  it("key is the same for equal selectors and configs, whatever the namespace order", () => {
    expect(key("a")).toBe(key("a"));
    expect(key("a", { namespaces: { x: "1", y: "2" } })).toBe(
      key("a", { namespaces: { y: "2", x: "1" } }),
    );
  });

  it("key differs when the selector or any config value differs", () => {
    const keys = [
      key("a"),
      key("b"),
      key("a", { prefix: "./" }),
      key("a", { doctype: "html5" }),
      key("a", { builtins: "always" }),
      key("a", { namespaces: {} }),
      key("a", { namespaces: { x: "1" } }),
      key("a", { namespaces: { x: "2" } }),
      key("a", { namespaces: { y: "1" } }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("key does not change when the caller's namespaces do", () => {
    const namespaces: Record<string, string> = { x: "1" };
    const before = key("mutated", { namespaces });
    namespaces.x = "2";
    expect(key("mutated", { namespaces })).not.toBe(before);
    expect(key("mutated", { namespaces: { x: "1" } })).toBe(before);
  });

  it("clear_cache drops the cached expressions", () => {
    SelectorCache.set(key("a"), ["//a"]);
    expect(SelectorCache.get(key("a"))).toEqual(["//a"]);
    SelectorCache.clearCache();
    expect(SelectorCache.get(key("a"))).toBeUndefined();
  });
});
