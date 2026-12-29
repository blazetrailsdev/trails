import { describe, expect, it } from "vitest";
import { Hash, TypeError } from "@blazetrails/ruby-compat";
import { Base } from "../../lib/backend/base.js";
import { KeyValue, SubtreeProxy } from "../../lib/backend/key-value.js";
import { deepSymbolizeKeys } from "../../lib/utils.js";

describe("prototype-chain method_missing", () => {
  it("a subclass with a #private field still answers the dynamic names", () => {
    const store = {
      get: (key: string) => (key === "en.foo.bar" ? JSON.stringify("baz") : null),
      set: () => {},
      keys: () => [],
    };
    class Sub extends SubtreeProxy {
      #secret = 1;
      secret(): number {
        return this.#secret;
      }
    }
    const sub = new Sub("en.foo", store as never);
    expect(sub.secret()).toBe(1);
    expect(sub.isNil()).toBe(true);
    expect(sub.get("bar")).toBe("baz");
    expect(sub.hasKey("bar")).toBe(true);
    expect(sub.hasKey("missing")).toBe(false);
    expect(sub.isNil()).toBe(false);
    expect(Object.getPrototypeOf(sub)).toBe(Sub.prototype);
    expect(sub.isA(Hash)).toBe(true);
    expect(sub.isKindOf(SubtreeProxy)).toBe(true);
    expect(sub.isInstanceOf(Hash)).toBe(true);
    expect(sub.isInstanceOf(Sub)).toBe(true);
    expect(sub.isInstanceOf(SubtreeProxy)).toBe(false);
    expect(() => sub.isA(null)).toThrow(TypeError);
    expect(() => sub.isInstanceOf(null)).toThrow(TypeError);
    expect(() => sub.isA({})).toThrow(TypeError);
    expect(() => sub.isInstanceOf({})).toThrow(TypeError);
    expect(() => sub.isA(() => {})).toThrow(TypeError);
    expect(() => sub.isInstanceOf(() => {})).toThrow(TypeError);
    expect(SubtreeProxy.prototype.isKindOf).toBe(SubtreeProxy.prototype.isA);
  });
});

describe("Backend::KeyValue", () => {
  it("includes Base without replacing KeyValue's own members", () => {
    expect(KeyValue.prototype.storeTranslations).not.toBe(Base.prototype.storeTranslations);
    expect(KeyValue.prototype.availableLocales).not.toBe(Base.prototype.availableLocales);
    expect(typeof new KeyValue(null).transliterate).toBe("function");
  });
});

describe("KeyValue#storeTranslations data contract", () => {
  it("takes Hash data: a plain-object subtree is written over, not merged", () => {
    const store = new Map<string, string>();
    const backend = new KeyValue(store, true);
    backend.storeTranslations("en", { foo: { bar: "bar", baz: "baz" } });
    backend.storeTranslations("en", { foo: { baz: "BAZ" } });
    expect(JSON.parse(store.get("en.foo")!)).toEqual({ baz: "BAZ" });
  });
});

describe("an empty key", () => {
  it("is the empty Symbol from deepSymbolizeKeys, at any depth", () => {
    const inner = deepSymbolizeKeys({ "": { "": 1 } }).get(Symbol.for("")) as Map<unknown, unknown>;
    expect([...inner]).toEqual([[Symbol.for(""), 1]]);
  });

  it("is a lone colon in the middle of a flat key, and dropped from the end of one", () => {
    const backend = new KeyValue(new Map<string, unknown>() as never);
    backend.storeTranslations("en", { "": { a: 1 } });

    expect(backend["translations"]()).toEqual(deepSymbolizeKeys({ en: { a: 1, "": { a: 1 } } }));
  });
});

describe("a lone colon", () => {
  it("is a String, as a translation and as a default", () => {
    const backend = new KeyValue(new Map<string, unknown>() as never);
    backend.storeTranslations("tt", { errors: { template: { body: ":" } } });

    expect(backend.translate("tt", "errors.template.body")).toBe(":");
    expect(backend.translate("tt", "missing", { default: ":" })).toBe(":");
  });
});

describe("a Symbol inside a stored translation", () => {
  it("is written by its name, as ActiveSupport::JSON writes it", () => {
    const store = new Map<string, string>();
    const backend = new KeyValue(store);
    const [year, foo] = [Symbol.for("year"), Symbol.for("foo")];
    backend.storeTranslations("en", { order: [year], n: { one: "1", other: foo } });
    expect(store.get("en.order")).toBe('["year"]');
    expect(store.get("en.n")).toBe('{"one":"1","other":"foo"}');
    expect(backend.translate("en", "n", { count: 5 })).toBe("foo");
  });
});
