import { describe, expect, it } from "vitest";
import { SelectorCache } from "../../lib/css/selector-cache.js";
import { XPathVisitor } from "../../lib/css/xpath-visitor.js";

const key = (selector: string, options: ConstructorParameters<typeof XPathVisitor>[0] = {}) =>
  SelectorCache.key({ selector, visitor: new XPathVisitor(options) });

describe("Nokogiri::CSS::SelectorCache", () => {
  it("finds a stored selector by an equal config, whatever the namespace order", () => {
    SelectorCache.set(key("a", { namespaces: { x: "1", y: "2" } }), ["//a"]);
    expect(SelectorCache.get(key("a", { namespaces: { y: "2", x: "1" } }))).toEqual(["//a"]);
  });

  it("keeps an entry for each selector and config", () => {
    const keys = () => [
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
    SelectorCache.clearCache();
    keys().forEach((k, i) => {
      expect(SelectorCache.get(k)).toBeUndefined();
      SelectorCache.set(k, [String(i)]);
    });
    expect(keys().map((k) => SelectorCache.get(k))).toEqual(keys().map((_, i) => [String(i)]));
  });

  it("does not follow a change to the caller's namespaces", () => {
    const namespaces: Record<string, string> = { x: "1" };
    SelectorCache.set(key("mutated", { namespaces }), ["//mutated"]);
    namespaces.x = "2";
    expect(SelectorCache.get(key("mutated", { namespaces }))).toBeUndefined();
    expect(SelectorCache.get(key("mutated", { namespaces: { x: "1" } }))).toEqual(["//mutated"]);
  });

  it("retains a key only once it is set", () => {
    expect(key("unset")).not.toBe(key("unset"));
    const stored = key("unset");
    SelectorCache.set(stored, ["//unset"]);
    expect(key("unset")).toBe(stored);
  });

  it("clear_cache drops the cached expressions", () => {
    SelectorCache.set(key("a"), ["//a"]);
    SelectorCache.clearCache();
    expect(SelectorCache.get(key("a"))).toBeUndefined();
  });
});
