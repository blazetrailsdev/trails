import { describe, expect, it } from "vitest";
import { reopenable } from "../lib/include.js";
import {
  NameError,
  NoMethodError,
  include,
  rbFSend,
  rbModAttrReader,
  rbModAttrWriter,
  rbModUndefMethod,
  rbObjRespondTo,
} from "../lib/index.js";

describe("rbModUndefMethod", () => {
  it("raises on a reopenable module's undef written through to an includer", () => {
    class Parent {
      b(): string {
        return "parent";
      }
    }
    const Mod: Record<PropertyKey, unknown> = { b: () => "mod" };
    Object.defineProperty(Mod, reopenable, { value: true });
    class Sub extends Parent {}
    include(Sub, Mod);
    rbModUndefMethod(Mod, "b");
    expect(() => rbFSend(new Sub(), "b")).toThrow(NoMethodError);
  });

  it("records a plain module's undef per name, not for its whole table", () => {
    class Parent {
      a(): string {
        return "a";
      }
      b(): string {
        return "b";
      }
    }
    const Mod: Record<string, unknown> = { a: undefined, b() {} };
    rbModUndefMethod(Mod, "b");
    class Sub extends Parent {}
    include(Sub, Mod);
    expect(rbFSend(new Sub(), "a")).toBe("a");
    expect(rbObjRespondTo(new Sub(), "b")).toBe(false);
    expect(() => rbFSend(new Sub(), "b")).toThrow(NoMethodError);
  });

  it("undefines both halves of an inherited accessor, in either order", () => {
    class Parent {}
    rbModAttrReader(Parent, "name");
    rbModAttrWriter(Parent, "name");
    for (const names of [
      ["name", "name="],
      ["name=", "name"],
    ]) {
      class Sub extends Parent {}
      rbModUndefMethod(Sub, ...names);
      expect(rbObjRespondTo(new Sub(), "name")).toBe(false);
      expect(rbObjRespondTo(new Sub(), "name=")).toBe(false);
      expect(() => rbFSend(new Sub(), "name=", 1)).toThrow(NoMethodError);
    }
  });

  it("keeps a class's own reader when undefining an inherited writer", () => {
    class Parent {}
    rbModAttrReader(Parent, "name");
    rbModAttrWriter(Parent, "name");
    class Sub extends Parent {
      name(): string {
        return "own";
      }
    }
    rbModUndefMethod(Sub, "name=");
    expect(rbFSend(new Sub(), "name")).toBe("own");
    expect(rbObjRespondTo(new Sub(), "name=")).toBe(false);
  });

  it("undefines a writer spelled setName and keeps the reader", () => {
    class Klass {
      name(): string {
        return "own";
      }
      setName(_value: unknown): void {}
    }
    rbModUndefMethod(Klass, "name=");
    expect(rbFSend(new Klass(), "name")).toBe("own");
    expect(rbObjRespondTo(new Klass(), "name=")).toBe(false);
    expect(() => rbFSend(new Klass(), "name=", 1)).toThrow(NoMethodError);
  });

  it("stops the search at a subclass, for each half", () => {
    class Parent {}
    rbModAttrReader(Parent, "name");
    rbModAttrWriter(Parent, "name");
    class Reader extends Parent {}
    expect(rbModUndefMethod(Reader, "name")).toBe(Reader);
    class Writer extends Parent {}
    rbModUndefMethod(Writer, "name=");
    expect(rbObjRespondTo(new Reader(), "name")).toBe(false);
    expect((new Reader() as { name?: unknown }).name).toBeUndefined();
    expect(() => rbFSend(new Reader(), "name")).toThrow(NoMethodError);
    expect(rbObjRespondTo(new Reader(), "name=")).toBe(true);
    expect(rbObjRespondTo(new Writer(), "name=")).toBe(false);
    expect(() => rbFSend(new Writer(), "name=", 1)).toThrow(NoMethodError);
    expect(rbFSend(new Writer(), "name")).toBe(null);
  });

  it("raises NameError for an undefined name", () => {
    class Klass {}
    expect(() => rbModUndefMethod(Klass, "missing")).toThrow(NameError);
  });

  it("undefines the reader and keeps the writer", () => {
    class Klass {}
    rbModAttrReader(Klass, "name");
    rbModAttrWriter(Klass, "name");
    rbModUndefMethod(Klass, "name");
    const k = new Klass();
    expect(() => rbFSend(k, "name")).toThrow(NoMethodError);
    expect(rbObjRespondTo(k, "name=")).toBe(true);
  });

  it("undefines the writer and keeps the reader", () => {
    class Klass {}
    rbModAttrReader(Klass, "name");
    rbModAttrWriter(Klass, "name");
    rbModUndefMethod(Klass, "name=");
    const k = new Klass();
    expect(rbFSend(k, "name")).toBe(null);
    expect(() => rbFSend(k, "name=", 1)).toThrow(NoMethodError);
  });

  it("keeps an unrelated own undefined data member a reader", () => {
    class Klass {
      b(): number {
        return 1;
      }
    }
    (Klass.prototype as unknown as { x: undefined }).x = undefined;
    rbModUndefMethod(Klass, "b");
    const k = new Klass();
    expect(rbFSend(k, "x")).toBe(undefined);
    expect(rbObjRespondTo(k, "b")).toBe(false);
  });
});
