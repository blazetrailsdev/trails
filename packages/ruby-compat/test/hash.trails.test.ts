import { ArgumentError } from "../lib/argument-error.js";
import { Enumerator } from "../lib/enumerator.js";
import { NoMethodError } from "../lib/no-method-error.js";
import { stderr } from "../lib/process-adapter.js";
import { TypeError } from "../lib/type-error.js";
import { describe, expect, it, vi } from "vitest";
import {
  hashClear,
  Hash,
  block,
  type ConflictBlock,
  deleteIf,
  dup,
  eachKey,
  eachValue,
  eachPair,
  except,
  fetch,
  rbBlockGivenP,
  rbHashSRuby2KeywordsHash,
  rbHashSRuby2KeywordsHashP,
  hasKey,
  hashAref,
  hashAset,
  hashDelete,
  hashReplace,
  isInclude,
  keepIf,
  merge,
  mergeBang,
  reject,
  size,
  slice,
  keys,
  transformValues,
  update,
  valuesAt,
  shift,
} from "../lib/hash.js";
import { coreHashMergeKwd } from "../lib/keyword-splat.js";
import { rbAryDig, rbObjDig } from "../lib/hash.js";
import { rbAryInspect, rbHashInspect, rbInspect, rbObjAsString } from "../lib/object.js";
import { KeyError } from "../lib/key-error.js";
import { FrozenError } from "../lib/frozen-error.js";
import { IndexError } from "../lib/index-error.js";
import { RuntimeError } from "../lib/runtime-error.js";
import { rbObjDup } from "../lib/include.js";

describe("Hash#fetch", () => {
  it("raises NoMethodError on a receiver with no fetch, as nil or a String has none", () => {
    expect(() => fetch(null as never, "k")).toThrow(NoMethodError);
    expect(() => fetch("abc" as never, "length")).toThrow(NoMethodError);
    expect(() => fetch(42 as never, "k")).toThrow(NoMethodError);
    expect(() => fetch(true as never, "k")).toThrow("undefined method 'fetch' for true");
  });

  it("raises TypeError for an Array receiver and a String index, as NUM2LONG does", () => {
    expect(() => fetch(["a"] as never, "0")).toThrow(TypeError);
    expect(() => fetch(["a"] as never, "length")).toThrow(
      "no implicit conversion of String into Integer",
    );
  });

  it("looks up an object key in a Map, keeping a stored nil or false", () => {
    const key = {};
    expect(fetch(new Map([[key, null]]), key, 0)).toBeNull();
    expect(fetch(new Map([[key, false]]), key, true)).toBe(false);
    expect(fetch(new Map<object, number>(), key, 0)).toBe(0);
  });

  it("returns a stored null rather than the default", () => {
    expect(fetch({ offset: null }, "offset", 0)).toBeNull();
    expect(fetch({ offset: undefined }, "offset", 0)).toBe(0);
  });

  it("returns a stored false rather than the default", () => {
    expect(fetch({ verbose: false }, "verbose", true)).toBe(false);
  });

  it("does not read an inherited JavaScript property as a stored key", () => {
    expect(fetch({}, "toString", "default")).toBe("default");
    expect(() => fetch({}, "toString")).toThrow('key not found: "toString"');
    expect(hasKey({}, "toString")).toBe(false);
  });

  it("returns the default for an absent key", () => {
    expect(fetch({}, "offset", 0)).toBe(0);
  });

  it("raises KeyError with the quoted key when no default is given", () => {
    expect(() => fetch({}, "expression")).toThrow(KeyError);
    expect(() => fetch({}, "expression")).toThrow('key not found: "expression"');
    expect(() => fetch({}, ":expression")).toThrow("key not found: :expression");
  });

  it("sets the receiver and key on the KeyError, as rb_key_err_raise does", () => {
    const hash = { a: 1 };
    let error: unknown;
    try {
      fetch(hash, "b");
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(IndexError);
    expect((error as KeyError).receiver()).toBe(hash);
    expect((error as KeyError).key()).toBe("b");
  });

  it("ellipsizes a description past 65 characters, as rb_str_ellipsize does", () => {
    expect(() => fetch({}, "k".repeat(80))).toThrow(`key not found: "${"k".repeat(61)}...`);
  });
});

describe("Hash#fetch with a block", () => {
  it("yields the missing key and returns what the block returns", () => {
    const keys: string[] = [];
    expect(
      fetch(
        { a: 1 },
        "b",
        block((key) => (keys.push(key), 42)),
      ),
    ).toBe(42);
    expect(keys).toEqual(["b"]);
  });

  it("yields for an undefined-valued key, which is an absent keyword", () => {
    expect(
      fetch(
        { a: undefined },
        "a",
        block(() => "yielded"),
      ),
    ).toBe("yielded");
    expect(hasKey({ a: undefined }, "a")).toBe(false);
    expect(hasKey({ a: null }, "a")).toBe(true);
    expect(hasKey(Object.assign(Object.create(null), { a: undefined }), "a")).toBe(false);
    expect(coreHashMergeKwd({ name: "n" }, { name: undefined, column: null })).toEqual({
      name: "n",
      column: null,
    });
    expect(coreHashMergeKwd({ name: "n" }, { name: "kw" })).toEqual({ name: "kw" });
  });

  it("keeps a callable default as a default when it is not marked a block", () => {
    const fallback = () => "called";
    expect(fetch<unknown>({}, "a", fallback)).toBe(fallback);
  });
});

describe("Hash#[] and Hash#[]= on a non-Hash receiver", () => {
  class Store {
    seen: Record<string, unknown> = {};
    get(key: string): unknown {
      return `got ${key}`;
    }
    set(key: string, value: unknown): void {
      this.seen[key] = value;
    }
    eachValue(block: (value: unknown) => void): void {
      block("each");
    }
    transformValues(block: (value: unknown) => unknown): Record<string, unknown> {
      return { a: block("value") };
    }
    except(...keys: string[]): Record<string, unknown> {
      return { excepted: keys };
    }
  }

  it("sends [] and []= to the receiver's own get and set", () => {
    const store = new Store();
    expect(hashAref(store, "a")).toBe("got a");
    expect(hashAset(store, "a", 1)).toBe(1);
    expect(store.seen).toEqual({ a: 1 });
  });

  it("sends each_value, transform_values and except to the receiver", () => {
    const store = new Store();
    const yielded: unknown[] = [];
    eachValue(store, (value) => yielded.push(value));
    expect(yielded).toEqual(["each"]);
    expect(transformValues(store, (value) => `${String(value)}!`)).toEqual({ a: "value!" });
    expect(except(store, "x", "y")).toEqual({ excepted: ["x", "y"] });
  });

  it("answers nil for a plain-object miss, an Object.prototype member included", () => {
    for (const key of ["b", "toString", "constructor", "__proto__"]) {
      expect(hashAref({ a: 1 }, key)).toBeNull();
      expect(hashAref(Object.create(null) as object, key)).toBeNull();
    }
  });

  it("lets a receiver's get read its own plain store through hashAref", () => {
    class Wrapper {
      store: Record<string, unknown> = { get: "data" };
      get(key: string): unknown {
        return hashAref(this.store, key);
      }
    }
    expect(hashAref(new Wrapper(), "get")).toBe("data");
    expect(hashAref(new Wrapper(), "missing")).toBeNull();
  });

  it("reads a plain hash's own get and set keys as data", () => {
    const hash: Record<string, unknown> = { get: () => "no", set: 1 };
    expect(hashAref(hash, "missing")).toBeNull();
    expect(hashAset(hash, "set", 2)).toBe(2);
    expect(hash.set).toBe(2);
  });
});

describe("Hash#[] with a binary String key", () => {
  it("finds a 7-bit String by the binary String that spells it, and the reverse", () => {
    const h = new Hash<string | Uint8Array, number>();
    h.set("ab12", 1);
    h.set(Uint8Array.of(0x63, 0x64), 2);
    expect(h.get(Uint8Array.of(0x61, 0x62, 0x31, 0x32))).toBe(1);
    expect(h.get("cd")).toBe(2);
    expect(h.get(Uint8Array.of(0xe9))).toBeUndefined();
    expect(h.get("é")).toBeUndefined();
  });

  it("finds a String by a binary String too long to spread as arguments", () => {
    const h = new Hash<string | Uint8Array, number>();
    h.set("a".repeat(300000), 1);
    expect(h.get(new Uint8Array(300000).fill(0x61))).toBe(1);
  });
});

describe("Hash#key?", () => {
  it("is true for a stored null and false for an absent key", () => {
    expect(hasKey({ offset: null }, "offset")).toBe(true);
    expect(hasKey({}, "offset")).toBe(false);
  });

  it("reads a Map-backed Hash's table, as each_key walks it", () => {
    const hash = new Map<string, unknown>([["offset", null]]);
    expect(hasKey(hash, "offset")).toBe(true);
    expect(hasKey(hash, "size")).toBe(false);
    expect(eachKey(hash)).toEqual(["offset"]);
    const seen: string[] = [];
    expect(eachKey(hash, (key) => seen.push(key))).toBe(hash);
    expect(seen).toEqual(["offset"]);
  });
});

describe("Hash#include?", () => {
  it("is Hash#key?", () => {
    expect(isInclude({ offset: null }, "offset")).toBe(true);
    expect(isInclude({}, "toString")).toBe(false);
  });
});

describe("Hash#merge", () => {
  it("returns a new hash and leaves the receiver untouched", () => {
    const defaults = { controller: "photos", action: "index" };
    expect(merge(defaults, { action: "show" })).toEqual({ controller: "photos", action: "show" });
    expect(defaults).toEqual({ controller: "photos", action: "index" });
  });

  it("applies each argument in turn", () => {
    expect(merge({ a: 1 }, { b: 2 }, { b: 3 })).toEqual({ a: 1, b: 3 });
  });

  it("carries a __proto__ key across as an ordinary key", () => {
    const hash = Object.assign(Object.create(null) as Record<string, number>, { ["__proto__"]: 1 });
    const merged = merge(hash, { a: 2 });
    expect(hasKey(merged, "__proto__")).toBe(true);
    expect("toString" in merged).toBe(false);
    expect(Object.getPrototypeOf(merged)).toBeNull();
  });
});

describe("Hash#update", () => {
  it("mutates the receiver and returns it", () => {
    const defaults: Record<string, unknown> = { controller: "photos" };
    expect(update(defaults, { action: "show" })).toBe(defaults);
    expect(defaults).toEqual({ controller: "photos", action: "show" });
  });

  it("raises FrozenError on a frozen receiver before reading any argument", () => {
    expect(() => update(Object.freeze({}))).toThrow(FrozenError);
    expect(() => update(Object.freeze({ a: 1 }), {})).toThrow("can't modify frozen Hash");
    const frozen = new Hash<string, number>().set("a", 1).freeze();
    expect(() => update(frozen)).toThrow(FrozenError);
    expect(() => update(frozen, 5 as never)).toThrow(FrozenError);
  });

  it("is the same body as merge!", () => {
    expect(mergeBang).toBe(update);
  });

  it("applies a Hash argument, as rb_hash_update's rb_to_hash_type does", () => {
    const defaults: Record<string, unknown> = { type: "submit" };
    const options = new Hash<string, unknown>();
    options.set("class", "extra");
    update(defaults, options);
    expect(defaults).toEqual({ type: "submit", class: "extra" });
  });

  it("converts an argument that answers to_hash, as rb_hash_update_call does", () => {
    class Params {
      permitted = true;
      toHash(): Hash<string, number> {
        return new Hash<string, number>().set("b", 2);
      }
    }
    expect(mergeBang({ a: 1 }, new Params())).toEqual({ a: 1, b: 2 });
  });

  it("raises TypeError for an argument with no to_hash, as rb_convert_type does", () => {
    expect(() => mergeBang({ a: 1 }, new Date(0) as never)).toThrow(
      new TypeError("no implicit conversion of Time into Hash"),
    );
  });
});

describe("Hash#merge! with a conflict block", () => {
  it("yields the key, the receiver's value and the argument's, and stores the result", () => {
    const yielded: unknown[][] = [];
    const hash = { a: 1, b: 2 };
    mergeBang(
      hash,
      { b: 20, c: 30 },
      block((key: string, oldValue: number, newValue: number) => {
        yielded.push([key, oldValue, newValue]);
        return oldValue;
      }),
    );
    expect(hash).toEqual({ a: 1, b: 2, c: 30 });
    expect(yielded).toEqual([["b", 2, 20]]);
  });

  it("detects the block by its mark, not by the argument's type", () => {
    const hash = { a: 1 };
    const unmarked = ((_key: string, left: number): number =>
      left) as unknown as ConflictBlock<number>;
    expect(() => update(hash, { a: 2 }, unmarked)).toThrow(
      new TypeError("no implicit conversion of Proc into Hash"),
    );
    expect(hash).toEqual({ a: 2 });
  });

  it("leaves merge's copy semantics alone", () => {
    const hash = { a: 1 };
    expect(
      merge(
        hash,
        { a: 2 },
        block((_key: string, left: number) => left),
      ),
    ).toEqual({ a: 1 });
    expect(hash).toEqual({ a: 1 });
  });
});

describe("Hash#freeze", () => {
  it("raises FrozenError from every mutator once frozen", () => {
    const hash = new Hash<string, number>();
    hash.set("a", 1);
    expect(hash.isFrozen()).toBe(false);
    expect(hash.freeze()).toBe(hash);
    expect(hash.isFrozen()).toBe(true);
    expect(() => hash.set("b", 2)).toThrow(FrozenError);
    expect(() => hash.set("b", 2)).toThrow('can\'t modify frozen Hash: {"a"=>1}');
    expect(() => hash.delete("a")).toThrow(FrozenError);
    expect(() => hash.clear()).toThrow(FrozenError);
    expect(() => hash.setDefault(0)).toThrow(FrozenError);
    expect(hash.get("a")).toBe(1);
  });

  it("sets the frozen hash as the FrozenError's receiver", () => {
    const hash = new Hash<string, number>().freeze();
    let error: unknown;
    try {
      hash.clear();
    } catch (e) {
      error = e;
    }
    expect((error as FrozenError).receiver()).toBe(hash);
  });
});

describe("Hash#delete_if", () => {
  it("mutates the receiver and returns it", () => {
    const hash: Record<string, number> = { foo: 0, bar: 1, baz: 2 };
    expect(deleteIf(hash, (_k, v) => v > 0)).toBe(hash);
    expect(hash).toEqual({ foo: 0 });
  });

  it("keeps a pair whose block answers nil or false, and drops one answering 0", () => {
    expect(
      deleteIf({ a: 1, b: 2, c: 3 }, (k) => (k === "a" ? 0 : k === "b" ? null : false)),
    ).toEqual({
      b: 2,
      c: 3,
    });
  });
});

describe("Hash#delete_if and Hash#keep_if on a Hash", () => {
  it("are sent to the receiver", () => {
    const hash = new Hash<string, number>().set("a", 1).set("b", 2);
    expect(deleteIf(hash as never, (k) => k === "a")).toBe(hash);
    expect([...hash.keys()]).toEqual(["b"]);
    expect(keepIf(hash as never, (k) => k === "a")).toBe(hash);
    expect(hash.size).toBe(0);
  });
});

describe("Hash#keep_if", () => {
  it("mutates and returns the receiver, keeping the pairs the block answers truthily for", () => {
    const hash = { foo: 0, bar: 1, baz: 2 };
    expect(keepIf(hash, (k) => k.startsWith("b"))).toBe(hash);
    expect(hash).toEqual({ bar: 1, baz: 2 });
  });

  it("drops a pair whose block answers nil or false, and keeps one answering 0", () => {
    expect(keepIf({ a: 1, b: 2, c: 3 }, (k) => (k === "a" ? 0 : k === "b" ? null : false))).toEqual(
      { a: 1 },
    );
  });
});

describe("Hash#reject", () => {
  it("returns a new hash and leaves the receiver untouched", () => {
    const hash = { foo: 0, bar: 1, baz: 2 };
    expect(reject(hash, (k) => k.startsWith("b"))).toEqual({ foo: 0 });
    expect(hash).toEqual({ foo: 0, bar: 1, baz: 2 });
  });

  it("carries a __proto__ key across as an ordinary key", () => {
    const hash = Object.assign(Object.create(null) as Record<string, number>, { ["__proto__"]: 1 });
    const rejected = reject(hash, (k) => k === "nope");
    expect(hasKey(rejected, "__proto__")).toBe(true);
    expect("toString" in rejected).toBe(false);
    expect(Object.getPrototypeOf(rejected)).toBeNull();
  });
});

describe("Hash#each_pair", () => {
  it("sends a receiver that is not a Hash its own each", () => {
    class Wrapper {
      each(block: (key: string, value: number) => void): void {
        block("foo", 0);
      }
    }
    const wrapper = new Wrapper() as unknown as Record<string, number>;
    const seen: [string, number][] = [];
    expect(eachPair(wrapper, (k, v) => seen.push([k, v]))).toBe(wrapper);
    expect(seen).toEqual([["foo", 0]]);
  });

  it("yields each key and value and returns the receiver", () => {
    const hash = { foo: 0, bar: 1 };
    const seen: [string, number][] = [];
    expect(eachPair(hash, (k, v) => seen.push([k, v]))).toBe(hash);
    expect(seen).toEqual([
      ["foo", 0],
      ["bar", 1],
    ]);
  });
});

describe("Hash#each_key", () => {
  it("yields each key and returns the receiver", () => {
    const hash = { foo: 0, bar: 1 };
    const seen: string[] = [];
    expect(eachKey(hash, (k) => seen.push(k))).toBe(hash);
    expect(seen).toEqual(["foo", "bar"]);
  });

  it("enumerates the keys when no block is given", () => {
    const hash = { foo: 0, bar: 1 };
    expect(eachKey(hash).filter((k) => hash[k as keyof typeof hash] > 0)).toEqual(["bar"]);
  });
});

describe("Hash#transform_values", () => {
  it("returns a new hash with the same keys", () => {
    const hash = { foo: 0, bar: 1, baz: 2 };
    expect(transformValues(hash, (v) => v * 100)).toEqual({ foo: 0, bar: 100, baz: 200 });
    expect(hash).toEqual({ foo: 0, bar: 1, baz: 2 });
  });

  it("answers a bare Hash for a Hash receiver, without its default", () => {
    const hash = new Hash<string, number>(7);
    hash.set("foo", 1);
    const result = transformValues(hash, (v) => v * 100);
    expect(result).toBeInstanceOf(Hash);
    expect([...result]).toEqual([["foo", 100]]);
    expect(result.get("bar")).toBeUndefined();
  });
});

describe("a Hash send to a receiver that defines the method itself", () => {
  class Row {
    constructor(private readonly row: Record<string, unknown>) {}
    isKey(column: string): boolean {
      return column.toLowerCase() in this.row;
    }
    keys(): string[] {
      return Object.keys(this.row);
    }
    eachKey(block: (key: string) => void): void {
      this.keys().forEach((k) => block(k));
    }
    fetch(column: string, fallback?: () => unknown): unknown {
      return this.isKey(column) ? this.row[column.toLowerCase()] : fallback?.();
    }
  }
  const row = new Row({ id: 1, name: null });

  it("reaches the receiver's own fetch, key?, keys and each_key", () => {
    let missed = false;
    const miss = block(() => {
      missed = true;
    });
    expect(fetch(row, "NAME", miss)).toBeNull();
    expect(missed).toBe(false);
    expect(fetch(row, "age", miss)).toBeUndefined();
    expect(missed).toBe(true);
    expect([hasKey(row, "ID"), hasKey(row, "age")]).toEqual([true, false]);
    expect(keys(row)).toEqual(["id", "name"]);
    const seen: string[] = [];
    expect(eachKey(row, (key) => seen.push(key))).toBeUndefined();
    expect(seen).toEqual(["id", "name"]);
  });

  it("reads a plain object's fetch, isKey and keys entries as Hash data", () => {
    const hash = { fetch: () => 1, isKey: () => true, keys: () => [] };
    expect(hasKey(hash, "missing")).toBe(false);
    expect(keys(hash)).toEqual(["fetch", "isKey", "keys"]);
    expect(fetch(hash, "missing", 2)).toBe(2);
  });

  it("reads keys off an object that answers keys as a reader", () => {
    class Params {
      marker = true;
      get keys(): string[] {
        return ["title"];
      }
    }
    expect(keys(new Params())).toEqual(["title"]);
    expect(keys({ keys: ["a"] })).toEqual(["keys"]);
  });

  it("answers the keys of a Map", () => {
    expect(keys(new Map([["a", 1]]))).toEqual(["a"]);
  });
});

describe("Hash and JSON.stringify", () => {
  it("writes each pair, where a bare Map stringifies as {}", () => {
    const hash = new Hash<string, number[]>();
    hash.set("name", [1]);
    expect(JSON.stringify({ errors: hash })).toBe('{"errors":{"name":[1]}}');
  });

  it("writes a Symbol key under its name, as Symbol#to_s does", () => {
    const hash = new Hash<unknown, number>().set(Symbol.for("name"), 1).set(2, 3).set(":)", 4);
    expect(JSON.stringify(hash)).toBe('{"2":3,"name":1,":)":4}');
  });
});

describe("rbObjDup of a Hash", () => {
  it("copies the table through Hash#initialize_copy, unfrozen", () => {
    const hash = new Hash<unknown, number>().set(":a", 1).freeze();
    const dup = rbObjDup(hash);
    dup.set(":b", 2);
    expect([...dup]).toEqual([
      [":a", 1],
      [":b", 2],
    ]);
    expect([...hash]).toEqual([[":a", 1]]);
  });
});

describe("Hash#slice", () => {
  it("returns the entries for the given keys, in argument order", () => {
    expect(Object.entries(slice({ foo: 0, bar: 1, baz: 2 }, "baz", "foo"))).toEqual([
      ["baz", 2],
      ["foo", 0],
    ]);
  });

  it("keeps a __proto__ key as an ordinary key", () => {
    const hash = Object.assign(Object.create(null) as Record<string, number>, { ["__proto__"]: 1 });
    expect(hasKey(slice(hash, "__proto__"), "__proto__")).toBe(true);
  });

  it("ignores keys that are not found, an undefined-valued key among them", () => {
    expect(slice({ foo: undefined, bar: null }, "foo", "bar", "nope")).toEqual({ bar: null });
    expect(hasKey(slice({ foo: undefined }, "foo", "nope"), "nope")).toBe(false);
  });
});

describe("Hash#except", () => {
  it("returns a new hash excluding the given keys", () => {
    const hash = { a: 100, b: 200, c: 300 };
    expect(except(hash, "a")).toEqual({ b: 200, c: 300 });
    expect(hash).toEqual({ a: 100, b: 200, c: 300 });
  });

  it("keeps a __proto__ key as an ordinary key", () => {
    const hash = Object.assign(Object.create(null) as Record<string, number>, { ["__proto__"]: 1 });
    expect(hasKey(except(hash, "nope"), "__proto__")).toBe(true);
  });
});

describe("Hash#except on a Map-backed Hash", () => {
  it("returns a new bare Hash excluding the given keys", () => {
    class Sub<K, V> extends Hash<K, V> {}
    const hash = new Sub<string, number>();
    hash.setDefault(7);
    hash.set("a", 100).set("b", 200).set("c", 300);
    const result = except(hash, "a", "nope");
    expect(result.default()).toBe(new Hash().default());
    expect(result.constructor).toBe(Hash);
    expect([...result]).toEqual([
      ["b", 200],
      ["c", 300],
    ]);
    expect(hash.size).toBe(3);
  });

  it("keeps the receiver's compare_by_identity table", () => {
    const hash = new Hash<unknown, number>().compareByIdentity();
    const key = ["a"];
    hash.set(key, 1);
    expect(except(hash, ["a"]).size).toBe(1);
    expect(except(hash, key).size).toBe(0);
  });
});

describe("Hash#dup on a Map-backed Hash", () => {
  it("copies the receiver's own table into a new hash of its class", () => {
    class Sub<K, V> extends Hash<K, V> {}
    const hash = new Sub<string, number>();
    hash.set("a", 1).set("b", 2);
    const copy = dup(hash);
    expect(copy).not.toBe(hash);
    expect(copy).toBeInstanceOf(Sub);
    expect([...copy]).toEqual([...hash]);
  });
});

describe("Hash#each_value on a Map-backed Hash", () => {
  it("yields each value alone and returns the receiver", () => {
    const hash = new Hash<string, number>();
    hash.set("a", 1).set("b", 2);
    const seen: number[] = [];
    expect(eachValue(hash, (v) => seen.push(v))).toBe(hash);
    expect(seen).toEqual([1, 2]);
  });

  it("enumerates the values when no block is given", () => {
    const hash = new Hash<string, number>();
    hash.set("a", 1).set("b", 2);
    expect([...eachValue(hash)]).toEqual([1, 2]);
  });
});

describe("Hash#default", () => {
  it("returns the default value for every miss", () => {
    const hash = new Hash<string, number>(0);
    expect(hash.get("nope")).toBe(0);
    expect(hash.default()).toBe(0);
    expect(hash.defaultProc()).toBeUndefined();
  });

  it("runs the default_proc with the hash and the missing key", () => {
    const hash = new Hash<string, string>((h, key) => h.set(key, `No key ${key}`).get(key)!);
    hash.set("foo", "Hello");
    expect(hash.get("foo")).toBe("Hello");
    expect(hash.default("foo")).toBe("No key foo");
    expect(hash.get("bar")).toBe("No key bar");
    expect(hash.has("bar")).toBe(true);
  });

  it("returns nil from the no-argument arm when a default_proc is stored", () => {
    const hash = new Hash<string, number>(() => 1);
    expect(hash.default()).toBeUndefined();
  });

  it("clears the default_proc on a default= write", () => {
    const hash = new Hash<string, number>(() => 1);
    hash.setDefault(9);
    expect(hash.defaultProc()).toBeUndefined();
    expect(hash.get("nope")).toBe(9);
  });

  it("distinguishes a key equal only by string coercion", () => {
    const hash = new Hash<unknown, string>("miss");
    hash.set(1, "integer");
    expect(hash.get("1")).toBe("miss");
    expect(hash.get(1)).toBe("integer");
  });

  it("carries the default over a dup, as hash_dup does", () => {
    const hash = new Hash<string, number>(7);
    hash.set("a", 1);
    const copy = dup(hash);
    copy.set("b", 2);
    expect(copy.get("a")).toBe(1);
    expect(copy.get("miss")).toBe(7);
    expect(hash.has("b")).toBe(false);
  });

  it("carries the default_proc over a dup, as the RHASH_PROC_DEFAULT flag does", () => {
    const hash = new Hash<string, string>((_h, key) => `made ${String(key)}`);
    const copy = dup(hash);
    expect(copy.get("x")).toBe("made x");
    expect(copy.default()).toBeUndefined();
  });

  class Upcased extends Hash<string, number> {
    override set(key: string, value: number): this {
      return super.set(key.toUpperCase(), value);
    }
  }

  it("dups a Hash subclass into its own class without going through its []=, as rb_hash_dup does", () => {
    const hash = new Upcased();
    Hash.prototype.set.call(hash, "a", 1);

    expect(dup(hash)).toBeInstanceOf(Upcased);
    expect([...dup(hash)]).toEqual([["a", 1]]);
    expect(hash.toH()).toEqual({ a: 1 });
    hash.setDefault(0);
    expect(hash.toH().constructor).toBe(Hash);
  });

  it("builds a bare Hash from the pairs a to_h block returns, as rb_hash_to_h_block does", () => {
    const hash = new Upcased();
    Hash.prototype.set.call(hash, "a", 1);
    const result = hash.toH((key, value) => [`${key}_modified`, value + 1]);

    expect(result.constructor).toBe(Hash);
    expect([...result]).toEqual([["a_modified", 2]]);
  });

  it("raises for a to_h block result that is not a pair, as rb_hash_set_pair does", () => {
    const hash = new Hash<string, number>().set("a", 1);

    expect(() => hash.toH((key) => key as never)).toThrow(
      new TypeError("wrong element type String (expected array)"),
    );
    expect(() => hash.toH((key, value) => [key, value, 3] as never)).toThrow(
      new ArgumentError("element has wrong array length (expected 2, was 3)"),
    );
  });

  it("replaces the table and the default without going through a subclass's []=, as rb_hash_replace does", () => {
    const hash = new Upcased().set("stale", 0);
    const other = new Hash<string, number>(7).set("a", 1);

    expect(hash.replace(other)).toBe(hash);
    expect([[...hash], hash.default()]).toEqual([[["a", 1]], 7]);
    expect([...hash.replace({ b: 2 })]).toEqual([["b", 2]]);
    expect(() => hash.freeze().replace(other)).toThrow(FrozenError);
  });

  it("slices and updates a Hash receiver, the conflict block included", () => {
    const hash = new Hash<string, number>().set("a", 1).set("b", 2);

    const result = slice(hash, "b", "missing", "a");
    expect([result.constructor, [...result]]).toEqual([
      Hash,
      [
        ["b", 2],
        ["a", 1],
      ],
    ]);
    expect(update(hash, { a: 2, c: 3 })).toBe(hash);
    update(
      hash,
      new Map([["a", 10]]),
      block((_key: string, oldValue: number, newValue: number) => oldValue + newValue),
    );
    expect([...hash]).toEqual([
      ["a", 12],
      ["b", 2],
      ["c", 3],
    ]);
  });

  it("dups a plain object into a new object", () => {
    const hash = { a: 1 };
    const copy = dup(hash);
    copy.a = 2;
    expect(hash.a).toBe(1);
  });

  it("dups a plain object without ancestors, as rb_hash_dup does", () => {
    const hash = Object.assign(Object.create(null) as Record<string, number>, { ["__proto__"]: 1 });
    const copy = dup(hash);
    expect(hasKey(copy, "__proto__")).toBe(true);
    expect("toString" in copy).toBe(false);
    expect(Object.getPrototypeOf(copy)).toBeNull();
  });

  describe("inspect", () => {
    it("renders an empty hash as {}", () => {
      expect(rbInspect({})).toBe("{}");
    });

    it("renders keys and values as rb_inspect does, joined by =>", () => {
      expect(rbInspect({ a: 1, b: [1, null], c: { d: true }, e: ":sym" })).toBe(
        '{"a"=>1, "b"=>[1, nil], "c"=>{"d"=>true}, "e"=>:sym}',
      );
      expect(rbInspect({ f: 1.5, n: null, s: ":sym", empty: [] })).toBe(
        '{"f"=>1.5, "n"=>nil, "s"=>:sym, "empty"=>[]}',
      );
    });

    it("escapes strings as String#inspect does", () => {
      expect(rbInspect({ q: 'a"b\\c', t: "tab\there", esc: "\n\r\f\v\b\u0007\u001b" })).toBe(
        '{"q"=>"a\\"b\\\\c", "t"=>"tab\\there", "esc"=>"\\n\\r\\f\\v\\b\\a\\e"}',
      );
      expect(rbInspect({ nul: "\u0000", soh: "\u0001", del: "\u007f", nel: "\u0085" })).toBe(
        '{"nul"=>"\\u0000", "soh"=>"\\u0001", "del"=>"\\u007F", "nel"=>"\\u0085"}',
      );
      expect(rbInspect({ uni: "\u00e9\u{1f600}\u200b\ufffd" })).toBe(
        '{"uni"=>"\u00e9\u{1f600}\u200b\ufffd"}',
      );
      expect(rbInspect({ hash: "#z", interp: "#{y", dollar: "#$x", at: "#@y" })).toBe(
        '{"hash"=>"#z", "interp"=>"\\#{y", "dollar"=>"\\#$x", "at"=>"\\#@y"}',
      );
    });

    it("renders a recursive hash or array as MRI's recursive slot", () => {
      const hash: Record<string, unknown> = { a: 1 };
      hash.self = hash;
      expect(rbInspect(hash)).toBe('{"a"=>1, "self"=>{...}}');

      const ary: unknown[] = [1];
      ary.push(ary);
      expect(rbInspect({ ary })).toBe('{"ary"=>[1, [...]]}');
    });
  });
});

describe("eachValue", () => {
  it("yields each value alone and returns the receiver", () => {
    const h = { a: 1, b: 2 };
    const seen: number[] = [];
    expect(eachValue(h, (v) => seen.push(v))).toBe(h);
    expect(seen).toEqual([1, 2]);
  });

  it("enumerates the values when no block is given", () => {
    const enumerator = eachValue({ a: 1, b: null });
    expect(enumerator).toBeInstanceOf(Enumerator);
    expect([...enumerator]).toEqual([1, null]);
  });
});

describe("hashReplace", () => {
  it("empties the receiver, copies the other hash, and returns the receiver", () => {
    const hash: Record<string, unknown> = { foo: 0, bar: 1 };
    expect(hashReplace(hash, { baz: 2 })).toBe(hash);
    expect(hash).toEqual({ baz: 2 });
    expect(hashReplace(hash, hash)).toEqual({ baz: 2 });
  });

  it("raises FrozenError on a frozen receiver", () => {
    expect(() => hashReplace(Object.freeze({ foo: 0 }), {})).toThrow(/can't modify frozen Hash/);
  });

  it("empties a Hash receiver and copies a plain object into it", () => {
    const hash = new Hash<string, unknown>().set("foo", 0).set("bar", 1);
    expect(hashReplace(hash, { baz: 2 })).toBe(hash);
    expect([...hash]).toEqual([["baz", 2]]);
  });
});

describe("hashDelete", () => {
  it("raises FrozenError on a frozen receiver, hit or miss, as rb_hash_modify_check does", () => {
    const hash = Object.freeze({ foo: 0 });
    expect(() => hashDelete(hash, "foo")).toThrow(FrozenError);
    expect(() => hashDelete(hash, "missing")).toThrow(FrozenError);
  });

  it("removes the entry and returns its stored value, including a stored nil", () => {
    const hash: Record<string, number | null> = { foo: 0, bar: null };
    expect(hashDelete(hash, "foo")).toBe(0);
    expect(hashDelete(hash, "bar")).toBeNull();
    expect(hash).toEqual({});
  });

  it("returns nil for an absent key, or the block's value for it", () => {
    const hash: Record<string, number> = { foo: 0 };
    expect(hashDelete(hash, "baz")).toBeNull();
    expect(hashDelete(hash, "baz", (key) => `no ${key}`)).toBe("no baz");
    expect(hash).toEqual({ foo: 0 });
  });
});

describe("hashDelete on an Array", () => {
  it("removes the element and returns it, or nil when it is absent, as Array#delete does", () => {
    const ary = ["a", "b", "a"];
    expect(hashDelete(ary, "a")).toBe("a");
    expect(ary).toEqual(["b"]);
    expect(hashDelete(ary, "z")).toBeNull();
  });
});

describe("hashDelete on a Map", () => {
  it("removes the entry and returns its stored value, or nil for an absent key", () => {
    const hash = new Map<string, number>([["foo", 0]]);
    expect(hashDelete(hash, "foo")).toBe(0);
    expect(hashDelete(hash, "foo")).toBeNull();
    expect(hashDelete(hash, "foo", (key) => `no ${key}`)).toBe("no foo");
    expect(hash.size).toBe(0);
  });
});

describe("hashAref / hashAset", () => {
  it("reads a stored value and answers nil for an absent key, on either hash", () => {
    const key = () => {};
    expect(hashAref({ foo: 0 }, "foo")).toBe(0);
    expect(hashAref({ foo: 0 }, "toString")).toBeNull();
    expect(hashAref(new Map<unknown, unknown>([[key, "v"]]), key)).toBe("v");
    expect(hashAref(new Map(), "foo")).toBeNull();
  });

  it("reads a null-prototype hash, answering nil for an undefined value", () => {
    const hash = Object.assign(Object.create(null) as Record<string, unknown>, {
      foo: 0,
      get: "data",
      bar: undefined,
      baz: false,
    });
    expect(hashAref(hash, "foo")).toBe(0);
    expect(hashAref(hash, "get")).toBe("data");
    expect(hashAref(hash, "bar")).toBeNull();
    expect(hashAref(hash, "baz")).toBe(false);
  });

  it("stores the pair on either hash and returns the value", () => {
    const hash: Record<string, number> = {};
    const map = new Map<unknown, unknown>();
    expect(hashAset(hash, "foo", 1)).toBe(1);
    expect(hashAset(map, "foo", 1)).toBe(1);
    expect(hash).toEqual({ foo: 1 });
    expect([...map]).toEqual([["foo", 1]]);
  });

  it("raises FrozenError storing into a frozen hash", () => {
    expect(() => hashAset(Object.freeze({}), "foo", 1)).toThrow(FrozenError);
  });
});

describe("Hash#values_at", () => {
  it("answers nil for a key the hash does not hold", () => {
    expect(valuesAt({ a: 1 }, "a", "b")).toEqual([1, null]);
    expect(valuesAt(new Map([["a", 1]]), "a", "b")).toEqual([1, null]);
  });
});

describe("Hash keys by eql?", () => {
  it("finds an Integer key through either of its JS seats", () => {
    const h = new Hash<unknown, string>();
    h.set(1n, "one");
    expect(h.get(1)).toBe("one");
    expect(h.has(1n)).toBe(true);
    h.set(1, "uno");
    expect(h.size).toBe(1);
    h.set([2, 3], "pair");
    expect(h.get([2n, 3])).toBe("pair");
    expect(h.delete(1n)).toBe("uno");
    expect(h.has(1)).toBe(false);
  });

  it("collapses equal Array keys into one entry and keeps the first key", () => {
    const first = ["a", 1];
    const h = new Hash<unknown[], string>();
    h.set(first, "x");
    h.set(["a", 1], "y");
    expect(h.size).toBe(1);
    expect(h.keys()[0]).toBe(first);
    expect(h.get(["a", 1])).toBe("y");
    expect(h.has(["a", 1])).toBe(true);
    expect(h.delete(["a", 1])).toBe("y");
    expect(h.has(first)).toBe(false);
  });
});

class EqlKey {
  constructor(readonly id: number) {}
  hash(): number {
    return this.id;
  }
  eql(other: unknown): boolean {
    return other instanceof EqlKey && other.id === this.id;
  }
}

describe("Hash keyed on an object answering hash / eql?", () => {
  it("finds the entry through a different but eql? key", () => {
    const h = new Hash<EqlKey, string>();
    h.set(new EqlKey(1), "one");
    expect(h.get(new EqlKey(1))).toBe("one");
    expect(h.has(new EqlKey(2))).toBe(false);
  });

  it("separates keys that share a hash but are not eql?", () => {
    const h = new Hash<unknown, string>();
    h.set(new EqlKey(1), "key");
    h.set({ hash: () => 1, eql: () => false }, "other");
    expect(h.size).toBe(2);
    expect(h.get(new EqlKey(1))).toBe("key");
  });

  it("counts eql? keys together under Hash.new(0)", () => {
    const h = new Hash<EqlKey, number>(0);
    for (const key of [new EqlKey(1), new EqlKey(1), new EqlKey(2)]) {
      h.set(key, h.get(key)! + 1);
    }
    expect(h.get(new EqlKey(1))).toBe(2);
    expect(h.get(new EqlKey(2))).toBe(1);
    expect(h.get(new EqlKey(3))).toBe(0);
    expect(h.size).toBe(2);
  });

  it("populates one entry per eql? key from a default_proc", () => {
    const h = new Hash<EqlKey, number[]>((hash, key) => {
      const made: number[] = [];
      hash.set(key, made);
      return made;
    });
    h.get(new EqlKey(1))!.push(1);
    h.get(new EqlKey(1))!.push(2);
    expect(h.size).toBe(1);
    expect(h.get(new EqlKey(1))).toEqual([1, 2]);
  });
});

describe("Hash#shift", () => {
  it("removes the first entry and returns it, nil once the hash is empty", () => {
    const first = [1];
    const h = new Hash<unknown, string>("default");
    h.set(first, "a");
    h.set("b", "b");
    expect(h.shift()).toEqual([first, "a"]);
    expect(h.has([1])).toBe(false);
    h.set([1], "again");
    expect(h.size).toBe(2);
    expect(h.shift()).toEqual(["b", "b"]);
    expect(h.shift()).toEqual([[1], "again"]);
    expect(h.shift()).toBeUndefined();
  });

  it("removes the first entry without looking its key up, so a key mutated since is shifted", () => {
    const key = [1];
    const h = new Hash<unknown[], string>();
    h.set(key, "a");
    key.push(2);
    expect(h.shift()).toEqual([[1, 2], "a"]);
    expect(h.size).toBe(0);
    h.set([1], "b");
    h.set([1], "c");
    expect(h.size).toBe(1);
  });

  it("shifts while the hash is being iterated", () => {
    const h = new Hash<string, number>();
    h.set("a", 1);
    h.set("b", 2);
    const yielded: string[] = [];
    for (const [key] of h) {
      yielded.push(key);
      expect(h.shift()).toEqual(["a", 1]);
      break;
    }
    expect(yielded).toEqual(["a"]);
    expect(h.keys()).toEqual(["b"]);
  });

  it("raises FrozenError on a frozen hash, even an empty one", () => {
    expect(() => new Hash().freeze().shift()).toThrow(FrozenError);
  });
});

describe("Hash#compare_by_identity", () => {
  it("returns the receiver and answers compare_by_identity?", () => {
    const h = new Hash<unknown, number>();
    expect(h.isCompareByIdentity()).toBe(false);
    expect(h.compareByIdentity()).toBe(h);
    expect(h.isCompareByIdentity()).toBe(true);
  });

  it("keeps eql? keys as separate entries", () => {
    const first = [1];
    const h = new Hash<unknown, number>().compareByIdentity();
    h.set(first, 1);
    h.set([1], 2);
    expect(h.size).toBe(2);
    expect(h.get(first)).toBe(1);
    expect(h.get([1])).toBeUndefined();
    expect(h.has([1])).toBe(false);
    expect(h.delete([1])).toBeUndefined();
    expect(h.delete(first)).toBe(1);
    expect(h.size).toBe(1);
  });

  it("rehashes the stored keys, so an eql? key no longer finds them", () => {
    const stored = new EqlKey(1);
    const h = new Hash<EqlKey, number>(0);
    h.set(stored, 5);
    h.compareByIdentity();
    expect(h.get(new EqlKey(1))).toBe(0);
    expect(h.get(stored)).toBe(5);
    expect(h.delete(stored)).toBe(5);
    expect(h.size).toBe(0);
  });

  it("returns the default value for an eql? but not identical key", () => {
    const stored = new EqlKey(1);
    const h = new Hash<EqlKey, number>(0).compareByIdentity();
    h.set(stored, h.get(stored)! + 1);
    h.set(stored, h.get(stored)! + 1);
    expect(h.get(stored)).toBe(2);
    expect(h.get(new EqlKey(1))).toBe(0);
  });

  it("runs the default_proc once per identity", () => {
    const h = new Hash<EqlKey, number[]>((hash, key) => {
      const made: number[] = [];
      hash.set(key, made);
      return made;
    }).compareByIdentity();
    const stored = new EqlKey(1);
    h.get(stored)!.push(1);
    h.get(new EqlKey(1))!.push(2);
    expect(h.size).toBe(2);
    expect(h.get(stored)).toEqual([1]);
  });

  it("raises FrozenError on a frozen hash, and returns an identity hash as it is", () => {
    expect(() => new Hash().freeze().compareByIdentity()).toThrow(FrozenError);
    const h = new Hash().compareByIdentity().freeze();
    expect(h.compareByIdentity()).toBe(h);
  });

  it("raises RuntimeError during iteration, and not once the iteration has ended", () => {
    const h = new Hash<string, number>();
    h.set("a", 1);
    eachPair(h, () => {
      expect(() => h.compareByIdentity()).toThrow(RuntimeError);
      expect(() => h.compareByIdentity()).toThrow("compare_by_identity during iteration");
    });
    h.forEach(() => {
      h.forEach(() => {});
      expect(() => h.compareByIdentity()).toThrow(RuntimeError);
    });
    for (const _pair of h) {
      expect(() => h.compareByIdentity()).toThrow(RuntimeError);
    }
    for (const _pair of h.entries()) {
      expect(() => h.compareByIdentity()).toThrow(RuntimeError);
    }
    expect(h.isCompareByIdentity()).toBe(false);
    expect(() =>
      eachPair(h, () => {
        throw new IndexError("stop");
      }),
    ).toThrow(IndexError);
    expect(h.compareByIdentity().isCompareByIdentity()).toBe(true);
  });

  it("lowers the level when a for…of breaks, and keeps it for a suspended iterator", () => {
    const h = new Hash<string, number>();
    h.set("a", 1);
    h.set("b", 2);
    for (const _pair of h) break;
    const [first] = h;
    expect(first).toEqual(["a", 1]);
    const enumerator = h[Symbol.iterator]();
    enumerator.next();
    expect(() => h.compareByIdentity()).toThrow("compare_by_identity during iteration");
    enumerator.return(undefined);
    expect(h.compareByIdentity().isCompareByIdentity()).toBe(true);
  });

  it("raises FrozenError rather than RuntimeError while iterating a frozen hash", () => {
    const h = new Hash<string, number>();
    h.set("a", 1);
    h.freeze();
    eachPair(h, () => {
      expect(() => h.compareByIdentity()).toThrow(FrozenError);
    });
  });

  it("carries over a dup, as hash_copy copies the table's type", () => {
    const h = new Hash<unknown, number>().compareByIdentity();
    const copy = dup(h);
    expect(copy.isCompareByIdentity()).toBe(true);
    copy.set([1], 1);
    copy.set([1], 2);
    expect(copy.size).toBe(2);
  });

  it("stays an identity hash across clear", () => {
    const h = new Hash<unknown, number>().compareByIdentity();
    h.clear();
    h.set([1], 1);
    h.set([1], 2);
    expect(h.size).toBe(2);
  });
});

describe("block (a marked `&block`)", () => {
  it("keeps the block's arity and passes the receiver an instance_exec gives it", () => {
    const receiver = { name: "david" };
    const blk = block(function (this: { name: string }, greeting: string) {
      return `${greeting} ${this.name}`;
    });
    expect(blk.length).toBe(1);
    expect(blk.call(receiver, "hello")).toBe("hello david");
  });

  it("reports the block's arity at every arity and passes every argument through", () => {
    const fns = [
      (...args: number[]) => args,
      (a: number, ...args: number[]) => [a, ...args],
      (a: number, b: number, ...args: number[]) => [a, b, ...args],
      (a: number, b: number, c: number, ...args: number[]) => [a, b, c, ...args],
    ];
    fns.forEach((fn, arity) => {
      const blk = block<(...args: number[]) => number[]>(fn);
      expect(blk.length).toBe(arity);
      expect(blk(1, 2, 3, 4)).toEqual([1, 2, 3, 4]);
      expect(rbBlockGivenP(blk)).toBe(true);
      expect(rbBlockGivenP(fn)).toBe(false);
    });
  });

  it("passes exactly the arguments it was called with, at every arity", () => {
    const counts = [
      function () {
        return arguments.length;
      },
      function (_a: unknown) {
        return arguments.length;
      },
      function (_a: unknown, _b: unknown) {
        return arguments.length;
      },
      function (_a: unknown, _b: unknown, _c: unknown) {
        return arguments.length;
      },
    ] as ((...args: unknown[]) => number)[];
    for (const fn of counts) {
      const blk = block(fn) as unknown as (...args: unknown[]) => number;
      expect(blk()).toBe(0);
      expect(blk(1)).toBe(1);
      expect(blk(1, 2)).toBe(2);
      expect(blk(1, 2, 3, 4)).toBe(4);
    }
  });

  it("is not called by a fetch that finds the key, on a plain hash or a Map", () => {
    const blk = block(() => {
      throw new Error("yielded");
    });
    expect(fetch({ id: null }, "id", blk)).toBeNull();
    expect(fetch(new Map([["id", 1]]), "id", blk)).toBe(1);
    expect(() => fetch({}, "toString")).toThrow(KeyError);
  });

  it("hashAref answers a Hash's default on a miss, as rb_hash_default_value does", () => {
    const hash = new Hash<string, number>();
    hash.set("a", 1);
    expect(hashAref(hash, "missing")).toBe(null);
    hash.setDefault(7);
    expect(hashAref(hash, "a")).toBe(1);
    expect(hashAref(hash, "missing")).toBe(7);
    expect(hashAref(new Hash<string, string>((_h, key) => `no ${key}`), "x")).toBe("no x");
    expect(hashAref(new Hash<string, string | undefined>(() => undefined), "x")).toBe(null);
  });

  it("rbHashSRuby2KeywordsHash returns a flagged copy and leaves its argument unflagged", () => {
    const h = { k: 1 };
    const flagged = rbHashSRuby2KeywordsHash(h);
    expect(flagged).not.toBe(h);
    expect({ ...flagged }).toEqual({ k: 1 });
    expect(rbHashSRuby2KeywordsHashP(flagged)).toBe(true);
    expect(rbHashSRuby2KeywordsHashP(h)).toBe(false);
    expect(rbHashSRuby2KeywordsHashP({ k: 1 })).toBe(false);
    expect(rbHashSRuby2KeywordsHashP(dup(flagged))).toBe(false);
  });

  it("the ruby2_keywords flag is invisible to key enumeration and JSON", () => {
    const flagged = rbHashSRuby2KeywordsHash({ k: 1 });
    expect(Object.keys(flagged)).toEqual(["k"]);
    expect(Reflect.ownKeys(flagged)).toEqual(["k"]);
    expect(JSON.stringify(flagged)).toBe('{"k":1}');
  });

  it("rbHashSRuby2KeywordsHash flags a Hash, keeping its class and compare_by_identity", () => {
    const hash = new Hash<string, number>();
    hash.set("k", 1);
    const flagged = rbHashSRuby2KeywordsHash(hash);
    expect(flagged).toBeInstanceOf(Hash);
    expect(flagged.get("k")).toBe(1);
    expect(rbHashSRuby2KeywordsHashP(flagged)).toBe(true);
    expect(rbHashSRuby2KeywordsHashP(hash)).toBe(false);
    const empty = new Hash<string, number>().compareByIdentity();
    expect(rbHashSRuby2KeywordsHash(empty).isCompareByIdentity()).toBe(true);
    expect(rbHashSRuby2KeywordsHashP(rbHashSRuby2KeywordsHash(empty))).toBe(true);
    const identity = new Hash<object, number>().compareByIdentity();
    identity.set({}, 1);
    expect(rbHashSRuby2KeywordsHash(identity).isCompareByIdentity()).toBe(true);
  });

  it("the ruby2_keywords functions raise TypeError for a non-Hash", () => {
    expect(() => rbHashSRuby2KeywordsHashP([] as object)).toThrow(
      new TypeError("wrong argument type Array (expected Hash)"),
    );
    expect(() => rbHashSRuby2KeywordsHash(null as unknown as object)).toThrow(
      new TypeError("wrong argument type nil (expected Hash)"),
    );
  });
});

describe("Hash#size", () => {
  it("counts the pairs of a hash and the elements of an array", () => {
    expect(size({ a: 1, b: 2 })).toBe(2);
    expect(size(new Map([["a", 1]]))).toBe(1);
    expect(size(["a", "b", "c"])).toBe(3);
    expect(size({})).toBe(0);
  });
});

describe("Hash#key and Hash#has_value?", () => {
  it("key answers the first key whose value is ==, else nil", () => {
    const hash = new Hash<string, unknown>();
    hash.set("foo", 0).set("bar", 2).set("baz", 2).set("pair", [1, "a"]);

    expect(hash.key(0)).toBe("foo");
    expect(hash.key(2)).toBe("bar");
    expect(hash.key([1, "a"])).toBe("pair");
    expect(hash.key(3)).toBeNull();
  });

  it("hasValue compares each value with ==", () => {
    const hash = new Hash<string, unknown>();
    hash.set("foo", 0).set("pair", [1, "a"]).set("none", null);

    expect(hash.hasValue(0)).toBe(true);
    expect(hash.hasValue([1, "a"])).toBe(true);
    expect(hash.hasValue(null)).toBe(true);
    expect(hash.hasValue("0")).toBe(false);
  });
});

describe("Hash#merge (Hash receiver)", () => {
  it("answers a new Hash and leaves the receiver alone", () => {
    const hash = new Hash<string, number>();
    hash.set("a", 1);
    const other = new Hash<string, number>();
    other.set("a", 2).set("b", 3);

    const merged = hash.merge(other, { c: 4 });

    expect(merged).toBeInstanceOf(Hash);
    expect([...merged]).toEqual([
      ["a", 2],
      ["b", 3],
      ["c", 4],
    ]);
    expect([...hash]).toEqual([["a", 1]]);
  });

  it("yields a conflicting key to the block", () => {
    const hash = new Hash<string, number>();
    hash.set("a", 1);

    const merged = hash.merge(
      { a: 2 },
      { b: 3 },
      block((_key: string, oldValue: number, newValue: number) => oldValue + newValue),
    );

    expect([...merged]).toEqual([
      ["a", 3],
      ["b", 3],
    ]);
  });
});

const fetchAny = fetch as (...args: unknown[]) => unknown;

describe("Hash#fetch arity", () => {
  it("raises ArgumentError for more than two arguments", () => {
    expect(() => fetchAny({}, "k", 1, 2)).toThrow(
      "wrong number of arguments (given 3, expected 1..2)",
    );
  });

  it("warns that a block supersedes the default", () => {
    const write = vi.spyOn(stderr, "write").mockReturnValue(true);
    try {
      const blk = block((k: string) => `${k}!`);
      expect(fetchAny({ k: 1 }, "k", 2, blk)).toBe(1);
      expect(new Hash([["k", 1]]).fetch("j", 2, blk)).toBe("j!");
      expect(write).toHaveBeenCalledTimes(2);
      for (const [line] of write.mock.calls) {
        expect(line).toMatch(/warning: block supersedes default value argument\n$/);
      }
      new Hash([["k", 1]]).fetch("j", 2);
      expect(write).toHaveBeenCalledTimes(2);
    } finally {
      write.mockRestore();
    }
  });

  it("lets a block supersede the default", () => {
    expect(
      fetchAny(
        {},
        "k",
        1,
        block((k: string) => `${k}!`),
      ),
    ).toBe("k!");
  });
});

describe("Hash.new", () => {
  it("raises ArgumentError for a default and a block", () => {
    expect(() => new Hash("1", () => "2")).toThrow(ArgumentError);
  });
});

describe("Hash#fetch dispatch", () => {
  it("sends a receiver's own fetch exactly the arguments it was given", () => {
    const seen: number[] = [];
    const row = new (class {
      fetch(...args: unknown[]): unknown {
        seen.push(args.length);
        return args[1] ?? "own";
      }
    })();
    expect(fetch(row, "a")).toBe("own");
    expect(fetch(row, "a", undefined)).toBe("own");
    expect(fetch(row, "a", 7)).toBe(7);
    expect(seen).toEqual([1, 2, 2]);
  });

  it("forwards every argument to a receiver's own fetch past the default and block", () => {
    const seen: unknown[][] = [];
    const row = new (class {
      fetch(...args: unknown[]): unknown {
        seen.push(args);
        return "own";
      }
    })();
    const blk = (k: unknown) => k;
    expect((fetch as (...a: unknown[]) => unknown)(row, "a", 1, blk, 9)).toBe("own");
    expect(seen).toEqual([["a", 1, blk, 9]]);
  });

  it("raises ArgumentError for a third positional, as rb_hash_fetch_m does", () => {
    const f = fetch as (...a: unknown[]) => unknown;
    expect(() => f({ a: 1 }, "b", 1, 2)).toThrow(
      "wrong number of arguments (given 3, expected 1..2)",
    );
    expect(() =>
      f(
        { a: 1 },
        "b",
        1,
        2,
        block(() => 0),
      ),
    ).toThrow("wrong number of arguments (given 3, expected 1..2)");
  });

  it("does not read Object.prototype as a stored __proto__ key", () => {
    expect(fetch({}, "__proto__", 0)).toBe(0);
    expect(() => fetch({}, "__proto__")).toThrow(KeyError);
  });

  it("answers a plain object's stored value, default and block arms", () => {
    expect(fetch({ a: 1 }, "a")).toBe(1);
    expect(fetch({ a: null }, "a", 0)).toBe(null);
    expect(fetch({}, "a", 0)).toBe(0);
    expect(
      fetch(
        {},
        "a",
        block((k: string) => `${k}!`),
      ),
    ).toBe("a!");
    expect(fetch({ a: undefined }, "a", 0)).toBe(0);
    expect(() => fetch({ a: undefined }, "a")).toThrow(KeyError);
  });

  it("answers a Map's stored value, default and block arms", () => {
    const map = new Map<unknown, unknown>([[1, "one"]]);
    expect(fetch(map, 1, "x")).toBe("one");
    expect(fetch(map, 2, "x")).toBe("x");
    expect(
      fetch(
        map,
        2,
        block((k: unknown) => k),
      ),
    ).toBe(2);
    expect(() => fetch(map, 2)).toThrow(KeyError);
  });

  it("lets a block supersede a default, as rb_hash_fetch_m does", () => {
    const anyFetch = fetch as (...args: unknown[]) => unknown;
    expect(
      anyFetch(
        {},
        "a",
        0,
        block(() => 1),
      ),
    ).toBe(1);
  });
});

describe("hashClear on a receiver that answers clear", () => {
  it("sends the receiver its own clear and returns what it returns", () => {
    class Session {
      data: Record<string, unknown> = { a: 1 };
      clear(): Record<string, unknown> {
        return (this.data = {});
      }
    }
    const session = new Session();
    expect(hashClear(session)).toBe(session.data);
    expect(session.data).toEqual({});
  });

  it("deletes a plain object's keys", () => {
    const h = { a: 1, clear: 2 };
    hashClear(h);
    expect(h).toEqual({});
  });
});

describe("hashAset / hashDelete on a receiver with its own async []= / delete", () => {
  class AsyncStore {
    data: Record<string, unknown> = {};
    async set(key: string, value: unknown): Promise<void> {
      await Promise.resolve();
      this.data[key] = value;
    }
    delete(key: string, block?: (key: string) => unknown): unknown {
      if (key in this.data) {
        const value = this.data[key];
        delete this.data[key];
        return value;
      }
      return block ? block(key) : null;
    }
  }

  it("hashAset answers the receiver's set promise, settling to the value once stored", async () => {
    const store = new AsyncStore();
    const result = hashAset(store, "a", 1);
    expect(result).toBeInstanceOf(Promise);
    expect(await result).toBe(1);
    expect(store.data).toEqual({ a: 1 });
  });

  it("hashDelete sends the receiver its own delete, with the block", () => {
    const store = new AsyncStore();
    store.data.a = 1;
    expect(hashDelete(store, "a")).toBe(1);
    expect(store.data).toEqual({});
    expect(hashDelete(store, "b", (k: never) => `missing ${k}`)).toBe("missing b");
  });
});

describe("Hash#reject and Hash#select", () => {
  it("answer a new Hash in insertion order and leave the receiver alone", () => {
    const hash = new Hash<string, number>();
    hash.set("10", 1).set("2", 0).set("1", 3);
    expect([...hash.reject((_key, value) => value > 2)]).toEqual([
      ["10", 1],
      ["2", 0],
    ]);
    expect([...hash.select((_key, value) => (value === 0 ? null : 0))]).toEqual([
      ["10", 1],
      ["1", 3],
    ]);
    expect(hash.size).toBe(3);
  });
});

describe("shift (trails)", () => {
  it("removes and answers the first pair of a plain object, a Map and a Hash", () => {
    const object: Record<string, number> = { a: 1, b: 2 };
    expect(shift(object)).toEqual(["a", 1]);
    expect(object).toEqual({ b: 2 });
    const map = new Map([["a", 1]]);
    expect(shift(map)).toEqual(["a", 1]);
    expect(map.size).toBe(0);
    const hash = new Hash<string, number>();
    hash.set("a", 1);
    expect(shift(hash)).toEqual(["a", 1]);
    expect(hash.size).toBe(0);
  });

  it("answers nil for an empty hash and raises FrozenError for a frozen one", () => {
    expect(shift({})).toBe(null);
    expect(shift(new Map())).toBe(null);
    expect(() => shift(Object.freeze({ a: 1 }))).toThrow(FrozenError);
  });
});

describe("rb_obj_dig", () => {
  it("walks Hashes and Arrays, hands the rest to a dig, and ends on nil", () => {
    expect(new Hash<string, unknown>().replace([["k", [[1, 2]]]]).dig("k", 0, -1)).toBe(2);
    expect(rbAryDig([{ a: [null] }], 0, "a", 0, "b")).toBe(null);
    expect(rbObjDig({ dig: 1 }, "dig")).toBe(1);
    expect(rbObjDig([{ dig: (...args: unknown[]) => args }], 0, "dig")).toBeTypeOf("function");
  });

  it("raises for a String index and for a receiver with no dig", () => {
    expect(() => rbAryDig([1], "x")).toThrow("no implicit conversion of String into Integer");
    expect(() => rbAryDig([1], 0, 0)).toThrow("Integer does not have #dig method");
  });
});

describe("rb_inspect on a Hash or Array subclass", () => {
  class Loud extends Hash<string, number> {
    inspect() {
      return "loud";
    }
  }
  class LoudAry extends Array<number> {
    inspect() {
      return "loud";
    }
  }

  it("dispatches to its inspect, which to_s and the core inspect do not", () => {
    const hash = new Loud().replace([["a", 1]]);
    const ary = LoudAry.of(1) as LoudAry;
    expect(rbInspect([hash, ary])).toBe("[loud, loud]");
    expect([rbHashInspect(hash), rbObjAsString(hash)]).toEqual(['{"a"=>1}', '{"a"=>1}']);
    expect([rbAryInspect(ary), rbObjAsString(ary)]).toEqual(["[1]", "[1]"]);
  });
});

describe("a Hash subclass that converts its keys", () => {
  class Downcased extends Hash<string, unknown> {
    override has(key: string) {
      return super.has(key.toLowerCase());
    }
    override get(key: string) {
      return super.get(key.toLowerCase());
    }
    override set(key: string, value: unknown) {
      return super.set(key.toLowerCase(), value);
    }
    override fetch(key: string, ...rest: unknown[]) {
      return super.fetch(key.toLowerCase(), ...rest);
    }
    override slice(...keys: string[]) {
      return super.slice(...keys.map((key) => key.toLowerCase()));
    }
    override toString() {
      return "downcased";
    }
  }
  const hash = () => new Downcased().set("A", 1);

  it("answers the free fetch and slice through its own methods", () => {
    expect([fetch(hash(), "A"), fetch(hash(), "Z", 2)]).toEqual([1, 2]);
    expect([...slice(hash(), "A")]).toEqual([["a", 1]]);
    expect(() => Hash.prototype.fetch.call(hash(), "A")).toThrow(KeyError);
    expect(Hash.prototype.slice.call(hash(), "A").size).toBe(0);
  });

  it("is read and written raw by the methods rb_hash_aref and rb_hash_aset back", () => {
    expect([hash().dig("A"), hash().valuesAt("A"), hash().toProc()("A" as never)]).toEqual([
      undefined,
      [null],
      undefined,
    ]);
    expect(() => hash().fetchValues("A")).toThrow(KeyError);
    expect(hash().store("B", 2).keys()).toEqual(["a", "B"]);
    expect(
      hash()
        .transformKeysBang(() => "C")
        .keys(),
    ).toEqual(["C"]);
  });

  it("copies raw through initialize_copy and renders its own to_s", () => {
    expect(rbObjDup(hash().store("B", 2)).keys()).toEqual(["a", "B"]);
    expect(rbObjAsString(hash())).toBe("downcased");
  });
});

describe("Hash#zip", () => {
  it("pairs each entry with the other enums, filling with nil", () => {
    const h = new Hash<string, number>().set("foo", 0).set("bar", 1);
    expect(h.zip([7], new Set([8, 9]))).toEqual([
      [["foo", 0], 7, 8],
      [["bar", 1], null, 9],
    ]);
  });

  it("yields each sub-array to a block and returns nil", () => {
    const seen: unknown[] = [];
    expect(
      new Hash<string, number>().set("a", 1).zip([2], (tmp: unknown[]) => seen.push(tmp)),
    ).toBeNull();
    expect(seen).toEqual([[["a", 1], 2]]);
  });

  it("raises TypeError for an argument without each, even on an empty receiver", () => {
    expect(() => new Hash().zip(1)).toThrow(TypeError);
    expect(() => new Hash().zip(1)).toThrow("wrong argument type Integer (must respond to :each)");
  });
});

describe("Hash#cycle", () => {
  it("yields each pair n times and returns nil", () => {
    const a: unknown[] = [];
    const h = new Hash<string, number>().set("foo", 0).set("bar", 1);
    expect(h.cycle(2, (pair: unknown) => a.push(pair))).toBeNull();
    expect(a).toEqual([
      ["foo", 0],
      ["bar", 1],
      ["foo", 0],
      ["bar", 1],
    ]);
  });

  it("does not call the block for a count of zero or less", () => {
    const a: unknown[] = [];
    expect(
      new Hash<string, number>().set("a", 1).cycle(0, (pair: unknown) => a.push(pair)),
    ).toBeNull();
    expect(a).toEqual([]);
  });

  it("returns an Enumerator sized by enum_cycle_size without a block", () => {
    const h = new Hash<string, number>().set("a", 1).set("b", 2);
    expect(h.cycle()).toBeInstanceOf(Enumerator);
    expect(h.cycle(3)!.size()).toBe(6);
    expect(h.cycle()!.size()).toBe(Infinity);
  });
});

describe("Hash#except on a plain object", () => {
  it("answers a prototype-less object that holds a __proto__ key as data", () => {
    const hash = JSON.parse('{"__proto__": 1, "a": 2, "b": 3}') as Record<string, unknown>;
    const result = except(hash, "b");
    expect(Object.getPrototypeOf(result)).toBeNull();
    expect(Object.entries(result)).toEqual([
      ["__proto__", 1],
      ["a", 2],
    ]);
    expect("toString" in result).toBe(false);
  });
});

describe("a Symbol key of a Hash merged into a plain object", () => {
  const [a, b] = [Symbol.for("a"), Symbol.for("b")];
  const other = () => new Hash<unknown, number>().set(a, 2).set(b, 3);

  it("is stored by its name, as an object's keys are Strings", () => {
    expect(Object.entries(merge({ a: 1 }, other()))).toEqual([
      ["a", 2],
      ["b", 3],
    ]);
    expect(update({ a: 1 }, other())).toEqual({ a: 2, b: 3 });
    const sum: ConflictBlock<number> = block((_key: string, x: number, y: number) => x + y);
    expect(update({ a: 1 }, other(), sum)).toEqual({ a: 3, b: 3 });
    expect(hashReplace({ c: 1 }, other())).toEqual({ a: 2, b: 3 });
  });

  it("stays a Symbol in a Hash", () => {
    expect([...update(new Hash<string, number>(), other()).keys()]).toEqual([a, b]);
  });
});

describe("hashAref over a stored undefined", () => {
  it("answers nil whichever hash holds it", () => {
    expect(hashAref(new Map([["a", undefined]]), "a")).toBeNull();
    expect(hashAref(new Hash<string, unknown>(7).set("a", undefined), "a")).toBeNull();
    expect(hashAref({ a: undefined }, "a")).toBeNull();
    expect(hashAref(Object.assign(Object.create(null), { a: undefined }), "a")).toBeNull();
  });
});

describe("Hash#reject", () => {
  it("drops the receiver's default and keeps compare_by_identity", () => {
    const hash = new Hash<string, number>(7).set("a", 1);
    const rejected = reject(hash as never, () => false) as unknown as Hash<string, number>;
    expect([...rejected]).toEqual([["a", 1]]);
    expect(rejected.default()).toBeUndefined();

    const ident = new Hash<unknown, number>().compareByIdentity().set([1], 1);
    const kept = reject(ident as never, () => false) as unknown as Hash<unknown, number>;
    expect(kept.isCompareByIdentity()).toBe(true);
  });
});

describe("Hash#[]= over an object key", () => {
  it("hashes the key once", () => {
    let calls = 0;
    const key = () => ({ hash: () => ++calls && 1, eql: () => true });
    const hash = new Hash<object, number>().set(key(), 1);
    expect(calls).toBe(1);
    hash.set(key(), 2);
    expect(calls).toBe(2);
    expect([...hash.values()]).toEqual([2]);
  });
});
