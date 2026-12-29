import "@blazetrails/date";
import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

  it("assigns a key named after a method or a getter, and warns", () => {
    const mash = new Mash();
    Object.assign(mash, { size: 5, merge: 6 });
    expect(mash.keys()).toEqual(["size", "merge"]);
    expect(mash.merge({ a: 1 }).get("merge")).toBe(6);
    expect(log.string()).toContain("Hashie::Mash#merge");
    expect(Object.keys(mash)).toEqual([]);
  });

  it("runs a setter the class defines", () => {
    class Sub extends Mash {
      get upper(): string {
        return this.get("upper");
      }
      set upper(value: string) {
        this.set("upper", value.toUpperCase());
      }
    }
    const sub = new Sub();
    sub.upper = "a";
    expect(sub.upper).toBe("A");
  });

  it("assigns a __proto__ key without changing the prototype", () => {
    const mash = new Mash();
    mash.__proto__ = { a: 1 };
    expect(mash.keys()).toEqual(["__proto__"]);
    expect(mash).toBeExactInstanceOf(Mash);
  });

  it("converts by class", () => {
    class Sub extends Mash {}
    const [sub, hashie, own] = [new Sub({ a: 1 }), new Hashie.Hash(), new Mash({ b: 1 })];
    const plain = new (class {})();
    const native = new Hash().replace([[1, { c: 1 }]]);
    const mash = new Mash();
    Object.assign(mash, { sub, hashie, plain, own, native, array: [{ d: 1 }, [{ e: 1 }]] });
    expect(mash.sub).not.toBe(sub);
    expect(mash.sub).toBeExactInstanceOf(Sub);
    expect(mash.own).not.toBe(own);
    expect([mash.hashie, mash.plain]).toEqual([hashie, plain]);
    expect(mash.native.get(1).c).toBe(1);
    expect(mash.array).toBeExactInstanceOf(Hashie.Array);
    expect(mash.array[1][0].e).toBe(1);

    const holder = new Sub();
    holder.own = own;
    expect(holder.own).toBe(own);
    expect(new Sub({ own }).own).not.toBe(own);
    expect(new Sub({ own }).own).toBeExactInstanceOf(Mash);
  });

  it("merges deeply, yielding each conflict and never running the default block", () => {
    const raise = () => {
      throw new Error("ran");
    };
    const mash = new Mash({ user: { visits: 2 } }, null, raise);
    const merged = mash.merge(
      { user: { visits: 3, name: "a" } },
      block((_key: string, old: number, value: number) => old + value),
    );
    expect(merged.user.toHash()).toEqualRuby({ visits: 5, name: "a" });
    expect(mash.user.visits).toBe(2);
    expect(() => merged.missing).toThrow("ran");
  });

  it("converts the key in each keyed reader", () => {
    const mash = new Mash({ a: { b: 1 } }, 9);
    expect([
      mash.fetch(Symbol.for("a")),
      mash.fetch(Symbol.for("z"), 5),
      mash.dig(Symbol.for("a"), Symbol.for("b")),
    ]).toEqual([mash.a, 5, 1]);
    expect(mash.valuesAt(Symbol.for("a"), "z")).toEqual([mash.a, 9]);
    for (const reader of ["hasKey", "isMember", "isInclude", "isKey", "has"]) {
      expect(mash[reader](Symbol.for("a"))).toBe(true);
    }
    expect([mash.isRegularKey(Symbol.for("a")), mash.delete(Symbol.for("z"))]).toEqual([
      false,
      null,
    ]);
  });

  it("responds to its keys and to a suffixed name", () => {
    const mash = new Mash({ name: "a" });
    const names = ["name", "missing", "missing!", "missing?"];
    expect(names.map((name) => rbObjRespondTo(mash, name))).toEqual([true, false, true, true]);
    expect([mash.isPrefixMethod("name?"), mash.isPrefixMethod("missing?")]).toEqual([true, false]);
  });

  it("responds to the isX and xBang spelling of a suffixed name", () => {
    const mash = new Mash({ adfs: true, issuer: "i" });
    const names = ["isAdfs", "isMissing", "adfsBang", "missingBang", ":isAdfs"];
    expect(names.map((name) => rbObjRespondTo(mash, name))).toEqual(names.map(() => true));
    expect([mash.isAdfs, mash.isMissing]).toEqual([true, false]);
    for (const name of ["issue", "island", "is", "Bang", "isBlank"]) {
      expect(rbObjRespondTo(mash, name)).toBe(false);
    }
    expect(rbObjRespondTo(mash, "issuer")).toBe(true);
  });

  it("keeps a key spelled isX or xBang apart from a method collision", () => {
    const warn = vi.spyOn(Hashie.logger, "warn").mockImplementation(() => null as never);
    const mash = new Mash({ isAdfs: true, saveBang: 1 });
    mash.isOther = 2;
    expect(warn).not.toHaveBeenCalled();
    expect([mash.isAdfs, mash.saveBang, mash.isOther, mash.other]).toEqual([true, 1, 2, null]);
    warn.mockRestore();
  });

  it("raises FrozenError for an assignment to a frozen Mash", () => {
    const mash = new Mash({ name: "a" }).freeze();
    expect(() => (mash.name = "b")).toThrow(FrozenError);
  });

  it("binds an alias to the original method, not to a subclass's override", () => {
    class Sub extends Mash {
      override customReader(key: unknown): unknown {
        return `sub:${this.get(key)}`;
      }
    }
    const sub = new Sub({ name: "a" });
    expect([sub.get("name"), sub.customReader("name")]).toEqual(["a", "sub:a"]);
  });

  it("leaves the prototype readable and assignable", () => {
    class Sub extends Mash {}
    expect(Sub.prototype.missing).toBeUndefined();
    Sub.prototype.added = () => "added";
    expect(new Sub().added()).toBe("added");
  });

  it("dup is deep and regular_dup is shallow", () => {
    const mash = new Mash({ user: { name: "a" } }, 7);
    expect(mash.dup().user).not.toBe(mash.user);
    expect(mash.dup().missing).toBe(7);
    expect(mash.regularDup().user).toBe(mash.user);
    expect(rbObjDup(mash)).toBeExactInstanceOf(Mash);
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

  it("keeps the colon of a String key, and names a Symbol key", () => {
    const mash = new Mash({ ":a": 1 });
    mash.set(Symbol.for("b"), 2);
    expect(mash.get(":a")).toBe(1);
    expect(mash.get("a")).toBeNull();
    expect(mash.get("b")).toBe(2);
    expect([...mash.keys()]).toEqual([":a", "b"]);
  });

  it("takes a Symbol key, and never the text of one, for a key it already holds", () => {
    const text = new Mash({ ":size": 1 });
    text.set("size", 2);
    expect(log.string()).toContain("Hashie::Mash#size");

    log.truncate(0);
    log.rewind();
    const symbol = new Mash();
    symbol.regularWriter(Symbol.for("size"), 1);
    symbol.set("size", 2);
    expect(log.string()).toBe("");
  });
});
