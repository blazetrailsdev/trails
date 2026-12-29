import { I18n } from "../lib/i18n.js";
import { ActiveSupportJSON } from "../lib/json.js";
import { HashWithIndifferentAccess } from "../lib/hash-with-indifferent-access.js";
import { describe, expect, it } from "vitest";
import { Hash } from "@blazetrails/ruby-compat/hash";
import {
  deepMerge,
  deepStringifyKeys,
  deepStringifyKeysBang,
  deepSymbolizeKeys,
  deepTransformValues,
  deepTransformValuesBang,
  reverseMerge,
  reverseMergeBang,
  stringifyKeys,
  stringifyKeysBang,
  symbolizeKeys,
  transformKeys,
} from "../lib/hash-utils.js";

describe("transformKeys on a plain object", () => {
  it("answers a Hash keyed by the objects the block yields", () => {
    const a = { name: "a" };
    const b = { name: "b" };
    const keys: Record<string, object> = { x: a, y: b };
    const result = transformKeys({ x: 1, y: 2 }, (k) => keys[k]);
    expect(result).toBeInstanceOf(Hash);
    expect(result.get(a)).toBe(1);
    expect(result.get(b)).toBe(2);
  });

  it("keeps string keys yielded before the first object key", () => {
    const a = { name: "a" };
    const result = transformKeys({ x: 1, y: 2 }, (k) => (k === "x" ? "x" : a) as object);
    expect([...result.keys()]).toEqual(["x", a]);
  });

  it("answers a plain object when the block yields strings", () => {
    expect(transformKeys({ x: 1 }, (k) => k.toUpperCase())).toEqual({ X: 1 });
  });

  it("stores a __proto__ key as an own property, leaving the prototype alone", () => {
    const result = transformKeys({ x: 1 }, () => "__proto__");
    expect(Object.hasOwn(result, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  });
});

describe("reverseMerge on a Hash receiver", () => {
  it("answers other_hash.merge(self), the receiver's values winning", () => {
    const hash = new Hash<unknown, unknown>().set("a", 1).set("c", 3);
    const other = new Hash<unknown, unknown>().set("a", 0).set("b", 2);
    const result = reverseMerge(hash, other);
    expect(result).toBeInstanceOf(Hash);
    expect([...result]).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);
  });

  it("reverseMergeBang keeps the receiver's keys", () => {
    const hash = new Hash<string, unknown>().set("onlyPath", true);
    reverseMergeBang(hash, { onlyPath: false, controller: "d" });
    expect(hash.get("onlyPath")).toBe(true);
    expect(hash.get("controller")).toBe("d");
  });
});

describe("stringify_keys and a String that starts with a colon", () => {
  const mixed = () =>
    new Hash<unknown, unknown>()
      .set(":a", 1)
      .set(Symbol.for("b"), new Hash<unknown, unknown>().set(":c", 2).set(Symbol.for("d"), 3));

  it("changes only a Symbol key", () => {
    expect([
      ...(stringifyKeys(mixed() as never) as unknown as Map<string, unknown>).keys(),
    ]).toEqual([":a", "b"]);
    expect([
      ...(stringifyKeysBang(mixed() as never) as unknown as Map<string, unknown>).keys(),
    ]).toEqual([":a", "b"]);
    expect(stringifyKeys({ ":a": 1 })).toEqual({ ":a": 1 });
  });

  it("changes only a Symbol key at every depth", () => {
    for (const convert of [deepStringifyKeys, deepStringifyKeysBang]) {
      const hash = convert(mixed() as never) as unknown as Map<string, Map<string, unknown>>;
      expect([...hash.keys()]).toEqual([":a", "b"]);
      expect([...hash.get("b")!.keys()]).toEqual([":c", "d"]);
    }
  });
});

describe("deepTransformValues on a Hash subclass", () => {
  it("keeps an indifferent hash indifferent, at any depth", () => {
    const hash = new HashWithIndifferentAccess({ a: 1, b: { c: 2 } });
    const result = deepTransformValues(hash, (value) => (value as number) + 1);
    expect(result).toBeInstanceOf(HashWithIndifferentAccess);
    expect((result as HashWithIndifferentAccess<unknown>).get(Symbol.for("a"))).toBe(2);
    expect((result as HashWithIndifferentAccess<unknown>).get("b")).toBeInstanceOf(
      HashWithIndifferentAccess,
    );
    expect(deepTransformValuesBang(hash, String)).toBe(hash);
    expect(hash.get("a")).toBe("1");
  });
});

describe("a Ruby Symbol in JSON", () => {
  it("encodes a Symbol value as its name", () => {
    expect(ActiveSupportJSON.encode({ state: Symbol.for("fast"), text: ":fast" })).toBe(
      '{"state":"fast","text":":fast"}',
    );
  });

  it("encodes a symbolized Hash and a translated subtree by name, and keeps a String key", () => {
    const hash = new Hash<unknown, unknown>().set("a", new Hash().set(":)", 1));
    expect(ActiveSupportJSON.encode(symbolizeKeys(hash as never))).toBe('{"a":{":)":1}}');
    expect(ActiveSupportJSON.encode(deepSymbolizeKeys(hash))).toBe('{"a":{":)":1}}');
    I18n.backend().storeTranslations("en", { subtree: { title: "Hi", nested: { ":)": "x" } } });
    expect(ActiveSupportJSON.encode(I18n.t("subtree"))).toBe('{"title":"Hi","nested":{":)":"x"}}');
  });
});

describe("deepMerge of a Hash with Symbol keys into an object", () => {
  it("stores each key by its name", () => {
    const [a, b] = [Symbol.for("a"), Symbol.for("b")];
    const other = new Hash().set(a, new Hash().set(b, 2)) as never;
    expect(deepMerge({ a: { b: 1, c: 3 } }, other)).toEqual({ a: { b: 2, c: 3 } });
  });
});
