import "@blazetrails/date";
import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Hashie } from "../lib/hashie.js";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { rbInspect, rbModName, rbObjAsString } from "@blazetrails/ruby-compat/object";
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

  it("store writes the raw pair and transform_keys! the raw key", () => {
    const value = { b: 1 };
    const mash = new Mash({ a: 1 });
    mash.store(":a", value);
    expect([...mash]).toEqual([
      ["a", 1],
      [":a", value],
    ]);
    mash.transformKeysBang((key) => `:${key}`);
    expect(mash.keys()).toEqual([":a", "::a"]);
  });

  it("runs the default block once for values_at and dig", () => {
    const missed: unknown[] = [];
    const mash = Mash.get(null, null, (_hash, key) => missed.push(key));
    mash.valuesAt(":a");
    mash.dig(":b");
    expect(missed).toEqual(["a", "b"]);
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
});
