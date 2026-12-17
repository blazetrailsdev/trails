import "@blazetrails/date";
import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Hashie } from "../lib/hashie.js";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import { block, Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Logger } from "@blazetrails/ruby-compat/logger";
import {
  rbInspect,
  rbModName,
  rbObjAsString,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { StringIO } from "@blazetrails/ruby-compat/string-io";

const { Mash } = Hashie;

describe("Hashie::Mash", () => {
  let log: StringIO;
  let originalLogger: Logger;

  beforeEach(() => {
    log = new StringIO();
    originalLogger = Hashie.logger;
    Hashie.logger = new Logger(log);
  });

  afterEach(() => {
    Hashie.logger = originalLogger;
  });

  it("reads a stored key before any suffix", () => {
    const mash = new Mash({ isAdmin: "stored", nameBang: 1, name_: 2, then: 3 });
    expect([mash.isAdmin, mash.nameBang, mash.name_, mash.then]).toEqual(["stored", 1, 2, 3]);
  });

  it("stays silent for a protocol probe", async () => {
    const mash = new Mash(null, "default");
    expect(await mash).toBe(mash);
    expect(mash.asymmetricMatch).toBeUndefined();
    expect(mash.other).toBe("default");
  });

  it("reads ? with Ruby truthiness", () => {
    const mash = new Mash({ zero: 0, empty: "", no: false });
    expect([mash.isZero, mash.isNo, mash.isMissing]).toEqual([true, false, false]);
    expect(mash.methodMissing("empty?")).toBe(true);
  });

  it("assigns a key named after an inherited method", () => {
    const mash = new Mash();
    Object.assign(mash, { size: 5, values: 6 });
    expect(mash.toHash()).toEqualRuby({ size: 5, values: 6 });
    expect(mash.size).toBe(2);
  });

  it("raises FrozenError for an assignment to a frozen Mash", () => {
    const mash = new Mash({ name: "a" }).freeze();
    expect(() => (mash.name = "b")).toThrow(FrozenError);
  });

  it("leaves the prototype readable and assignable", () => {
    class Sub extends Mash {}
    expect(Sub.prototype.missing).toBeUndefined();
    Sub.prototype.added = () => "added";
    expect(new Sub().added()).toBe("added");
  });

  it("converts by class", () => {
    class Sub extends Mash {}
    class Plain {}
    const sub = new Sub({ a: 1 });
    const hashie = new Hashie.Hash([]);
    const plain = new Plain();
    const own = new Mash({ b: 1 });
    const mash = new Mash();
    mash.sub = sub;
    mash.hashie = hashie;
    mash.plain = plain;
    mash.own = own;
    mash.native = new Hash().replace([[1, { c: 1 }]]);
    mash.array = [{ d: 1 }, [{ e: 1 }]];
    expect(mash.sub).not.toBe(sub);
    expect(mash.sub).toBeExactInstanceOf(Sub);
    expect(mash.hashie).toBe(hashie);
    expect(mash.plain).toBe(plain);
    expect(mash.own).not.toBe(own);
    expect(mash.native.get(1).c).toBe(1);
    expect(mash.array).toBeExactInstanceOf(Hashie.Array);
    expect(mash.array[1][0].e).toBe(1);

    const holder = new Sub();
    holder.own = own;
    expect(holder.own).toBe(own);
    expect(new Sub({ own }).own).not.toBe(own);
    expect(new Sub({ own }).own).toBeExactInstanceOf(Mash);
  });

  it("updates without running the default block", () => {
    const raise = () => {
      throw new Error("ran");
    };
    const mash = new Mash({ a: { b: 1 } }, null, raise);
    expect(mash.merge({ a: { c: 2 } }).a.toHash()).toEqualRuby({ b: 1, c: 2 });
    expect(() => mash.missing).toThrow("ran");
  });

  it("yields each conflict to the merge block", () => {
    const mash = new Mash({ user: { visits: 2 }, seen: 1 });
    const merged = mash.merge(
      { user: { visits: 3, name: "a" } },
      block((_key: string, old: number, value: number) => old + value),
    );
    expect(merged.user.toHash()).toEqualRuby({ visits: 5, name: "a" });
    expect(mash.user.visits).toBe(2);
  });

  it("dup is deep and regular_dup is shallow", () => {
    const mash = new Mash({ user: { name: "a" } }, 7);
    expect(mash.dup().user).not.toBe(mash.user);
    expect(mash.dup().missing).toBe(7);
    expect(mash.regularDup().user).toBe(mash.user);
    expect(rbObjDup(mash)).toBeExactInstanceOf(Mash);
  });

  it("replace keeps the keys both hashes hold", () => {
    const mash = new Mash({ name: "a", age: 1 });
    expect(mash.replace({ name: "b" })).toBe(mash);
    expect(mash.toHash()).toEqualRuby({ name: "b" });
  });

  it("derives each copy as a Mash", () => {
    const mash = new Mash({ a: 1, b: null });
    for (const [copy, expected] of [
      [mash.slice(":a"), { a: 1 }],
      [mash.except(":a"), { b: null }],
      [mash.compact(), { a: 1 }],
      [mash.select((key) => key === "a"), { a: 1 }],
      [mash.reject((key) => key === "a"), { b: null }],
      [mash.transformKeys((key) => `${key}${key}`), { aa: 1, bb: null }],
      [mash.transformValues(() => 2), { a: 2, b: 2 }],
      [mash.reverseMerge({ a: 3, c: 4 }), { a: 1, c: 4, b: null }],
    ] as const) {
      expect(copy).toBeExactInstanceOf(Mash);
      expect(copy).toEqualRuby(expected);
    }
    expect(new Mash({ name: "author" }).invert().author).toBe("name");
  });

  it("converts the key in each keyed reader", () => {
    const mash = new Mash({ a: { b: 1 } }, 9);
    expect(mash.fetch(":a")).toBe(mash.a);
    expect(mash.fetch(":z", 5)).toBe(5);
    expect(mash.dig(":a", ":b")).toBe(1);
    expect(mash.valuesAt(":a", "z")).toEqual([mash.a, 9]);
    expect([mash.hasKey(":a"), mash.isMember(":a"), mash.isInclude(":a"), mash.has(":a")]).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(mash.isRegularKey(":a")).toBe(false);
    expect(mash.delete(":z")).toBeNull();
    mash.delete(":a");
    expect(mash.isEmpty()).toBe(true);
  });

  it("responds to its keys and to a suffixed name", () => {
    const mash = new Mash({ name: "a" });
    expect(
      ["name", "missing", "missing!", "missing?"].map((name) => rbObjRespondTo(mash, name)),
    ).toEqual([true, false, true, true]);
    expect([mash.isPrefixMethod("name?"), mash.isPrefixMethod("missing?")]).toEqual([true, false]);
  });

  it("inspects as its class through to_s, in a string and in rb_inspect", () => {
    const mash = new Mash({ name: "a" });
    const inspected = '#<Hashie::Mash name="a">';
    expect([`${mash}`, rbObjAsString(mash), rbInspect(mash)]).toEqual([
      inspected,
      inspected,
      inspected,
    ]);
    expect(rbModName(Hashie.Extensions.KeyConflictWarning.CannotDisableMashWarnings)).toBe(
      "Hashie::Extensions::KeyConflictWarning::CannotDisableMashWarnings",
    );
  });

  it("to_module answers the Mash from the named method", () => {
    const mash = new Mash();
    expect(mash.toModule().settings()).toBe(mash);
    expect(mash.toModule("configuration").configuration()).toBe(mash);
  });

  it("warns once for a key that a member hides", () => {
    const mash = new Mash({ size: 1, "foo=": 1, name: 2 });
    mash.set("size", 2);
    const lines = log.string().trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("Hashie::Mash#size defined in Map");
    expect(lines[1]).toContain("Hashie::Mash#foo=");
  });

  it("disables warnings on a subclass, inherited by its own subclass", () => {
    const { CannotDisableMashWarnings } = Hashie.Extensions.KeyConflictWarning;
    expect(() => Mash.disableWarnings()).toThrow(CannotDisableMashWarnings);

    class Child extends Mash {
      static {
        this.disableWarnings("size", "merge");
      }
    }
    class Grandchild extends Child {}
    new Grandchild({ size: 1, merge: 2 });
    expect(log.string()).toBe("");
    expect(Grandchild.disabledWarnings()).toEqual(["size", "merge"]);
    Grandchild.disableWarnings("size", "values");
    expect(Grandchild.disabledWarnings()).toEqual(["size", "merge", "values"]);
    expect(Child.disabledWarnings()).toEqual(["size", "merge"]);
    expect([Mash.isDisableWarnings(), Child.isDisableWarnings("zip")]).toEqual([false, false]);
  });

  it("memoizes each quiet subclass by its method keys", () => {
    const quiet = Mash.quiet("size");
    expect(Mash.quiet("size")).toBe(quiet);
    expect(Mash.quiet()).not.toBe(quiet);
    expect(new quiet({ size: 1 }).get("size")).toBe(1);
    new (Mash.quiet())({ values: 1 });
    expect(log.string()).toBe("");
    expect(quiet.isDisableWarnings("values")).toBe(false);
  });
});
