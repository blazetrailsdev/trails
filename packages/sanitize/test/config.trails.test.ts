import { describe, expect, it } from "vitest";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { Sanitize } from "@blazetrails/sanitize";

const { Config } = Sanitize;

describe("Config", () => {
  it("raises on adding to an allowlist of a built-in config", () => {
    const attributes = Config.RELAXED.attributes as Record<string, Set<string>>;
    expect(attributes.a).toBeInstanceOf(Set);
    expect(() => attributes.a.add("onclick")).toThrow(FrozenError);
    expect(attributes.a.has("onclick")).toBe(false);
  });

  it("merges a built-in allowlist into one that can be changed", () => {
    const attributes = Config.merge(Config.RELAXED.attributes, { b: ["id"] });
    const a = attributes.a as Set<string>;
    a.add("target");
    expect(a.has("target")).toBe(true);
    expect(attributes.b).toEqual(new Set(["id"]));
  });

  it("freezes a config that holds a JS Set", () => {
    const allowed = new globalThis.Set(["a"]);
    const config = Config.freezeConfig({ elements: allowed, list: [allowed] });
    expect(() => config.elements.add("b")).toThrow(FrozenError);
    expect(() => config.list[0].add("b")).toThrow(FrozenError);
    expect(() => Config.freezeConfig(allowed).add("b")).toThrow(FrozenError);
    expect([...config.elements]).toEqual(["a"]);
  });

  it("extends an allowlist of RELAXED without a cast", () => {
    const config = Config.merge(Config.RELAXED, {
      elements: [...Config.RELAXED.elements, "video"],
    });
    expect(config.elements).toEqual(new Set([...Config.RELAXED.elements, "video"]));
  });

  it("keeps transformers an Array, and a function the same function", () => {
    const transformer = () => null;
    const config = Config.merge(Config.DEFAULT, {
      transformers: [transformer],
      css: { importUrlValidator: transformer },
    });
    expect(config.transformers).toEqual([transformer]);
    expect((config.css as Record<string, unknown>).importUrlValidator).toBe(transformer);
  });

  it("does not read a key of Object.prototype as a stored value", () => {
    const merged = Config.merge({}, JSON.parse('{"__proto__": {"a": ["href"]}}') as object);
    expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
    expect(Object.keys(merged)).toEqual(["__proto__"]);
  });
});
