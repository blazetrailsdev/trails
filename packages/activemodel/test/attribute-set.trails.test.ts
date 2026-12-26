import { describe, it, expect } from "vitest";
import { Attribute } from "../lib/attribute.js";
import { UserProvidedDefault } from "../lib/attribute/user-provided-default.js";
import { AttributeSet } from "../lib/attribute-set.js";
import { registry } from "../lib/type.js";
import { Builder, LazyAttributeHash } from "../lib/attribute-set/builder.js";
import { IntegerType } from "../lib/type/integer.js";
import { StringType } from "../lib/type/string.js";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import { Hash, block, hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjClone, rbObjDup } from "@blazetrails/ruby-compat/include";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";

const typeRegistry = registry();

describe("AttributeSetTest", () => {
  it("freeze freezes the attributes hash", () => {
    const attributes = new AttributeSet({
      foo: Attribute.fromDatabase("foo", 1, typeRegistry.lookup("integer")),
    });

    attributes.freeze();

    expect(() =>
      attributes.set("bar", Attribute.fromDatabase("bar", 2, typeRegistry.lookup("integer"))),
    ).toThrow();
    expect(attributes.keys()).toEqual(["foo"]);
  });

  it("every writer on a frozen set raises FrozenError, as Ruby's frozen Hash does", () => {
    const frozen = (): AttributeSet =>
      new AttributeSet({
        foo: Attribute.fromDatabase("foo", 1, typeRegistry.lookup("integer")),
      }).freeze();

    expect(() =>
      frozen().set("bar", Attribute.fromDatabase("bar", 2, typeRegistry.lookup("integer"))),
    ).toThrow(FrozenError);
    expect(() => frozen().writeFromDatabase("foo", 2)).toThrow(FrozenError);
    expect(() => frozen().writeCastValue("foo", 2)).toThrow(FrozenError);
    expect(() => frozen().writeFromUser("bar", 2)).toThrow(FrozenError);
    expect(() => frozen().writeFromUser("foo", 2)).toThrow("can't modify frozen attributes");
    expect(() => frozen().freeze().freeze()).not.toThrow();
  });

  it("initialize_dup gives the copy its own attributes hash", () => {
    const attributes = new AttributeSet({
      foo: Attribute.fromDatabase("foo", 1, typeRegistry.lookup("integer")),
    });
    const duped = Object.assign(
      Object.create(Object.getPrototypeOf(attributes) as object),
      attributes,
    ) as AttributeSet;

    duped.initializeDup(attributes);
    duped.set("bar", Attribute.fromDatabase("bar", 2, typeRegistry.lookup("integer")));

    expect(duped.keys()).toEqual(["foo", "bar"]);
    expect(attributes.keys()).toEqual(["foo"]);
  });
  it("#cast_types returns a hash of attribute types", () => {
    const builder = new Builder({ foo: new IntegerType(), bar: new StringType() });
    const attributes = builder.buildFromDatabase({ foo: 1, bar: "a" });
    const types = attributes.castTypes();
    expect(hashAref(types, "foo")).toBeInstanceOf(IntegerType);
    expect(hashAref(types, "bar")).toBeInstanceOf(StringType);
  });

  it("#key? returns true for initialized attributes", () => {
    const builder = new Builder({ foo: new IntegerType(), bar: new StringType() });
    const attributes = builder.buildFromDatabase({ foo: 1, bar: "a" });
    expect(attributes.isKey("foo")).toBe(true);
    expect(attributes.isKey("bar")).toBe(true);
    expect(attributes.isKey("nonexistent")).toBe(false);
  });

  it("#reverse_merge! fills missing attributes from target", () => {
    const strType = typeRegistry.lookup("string");
    const intType = typeRegistry.lookup("integer");
    const a = new AttributeSet({ name: Attribute.fromDatabase("name", "Alice", strType) });
    const b = new AttributeSet({
      name: Attribute.fromDatabase("name", "Bob", strType),
      age: Attribute.fromDatabase("age", 30, intType),
    });
    a.reverseMergeBang(b);
    expect(a.fetchValue("name")).toBe("Alice");
    expect(a.fetchValue("age")).toBe(30);
  });

  it("fetch returns the attribute for the given name", () => {
    const intType = typeRegistry.lookup("integer");
    const foo = Attribute.fromDatabase("foo", 1, intType);
    const set = new AttributeSet({ foo });
    expect(set.fetch("foo")).toBe(foo);
  });

  it("fetch raises for an unknown name without a block", () => {
    const set = new AttributeSet({});
    expect(() => set.fetch("wibble")).toThrow();
  });

  it("fetch uses the given block for an unknown name", () => {
    const set = new AttributeSet({});
    const fallback = Attribute.null("wibble");
    expect(
      set.fetch(
        "wibble",
        block(() => fallback),
      ),
    ).toBe(fallback);
  });

  it("fetch returns an explicitly passed undefined default for an unknown name", () => {
    const set = new AttributeSet({});
    expect(set.fetch("wibble", undefined)).toBeUndefined();
  });

  it("fetch returns a function passed as a default without calling it", () => {
    const set = new AttributeSet({});
    const fallback = () => Attribute.null("wibble");
    expect(set.fetch<() => Attribute>("wibble", fallback)).toBe(fallback);
  });

  it("fetch returns the given default value for an unknown name", () => {
    const set = new AttributeSet({});
    const fallback = Attribute.null("wibble");
    expect(set.fetch("wibble", fallback)).toBe(fallback);
  });

  it("except returns a copy without the given names", () => {
    const intType = typeRegistry.lookup("integer");
    const set = new AttributeSet({
      foo: Attribute.fromDatabase("foo", 1, intType),
      bar: Attribute.fromDatabase("bar", 2, intType),
    });
    const rest = set.except("foo");
    expect(Object.hasOwn(rest, "foo")).toBe(false);
    expect(Object.hasOwn(rest, "bar")).toBe(true);
  });

  it("each_value yields every attribute", () => {
    const intType = typeRegistry.lookup("integer");
    const set = new AttributeSet({
      foo: Attribute.fromDatabase("foo", 1, intType),
      bar: Attribute.fromDatabase("bar", 2, intType),
    });
    const seen: unknown[] = [];
    set.eachValue((attr) => seen.push(attr.value()));
    expect(seen).toEqual([1, 2]);
  });

  it("include? returns true for initialized attributes", () => {
    const intType = typeRegistry.lookup("integer");
    const set = new AttributeSet({ foo: Attribute.fromDatabase("foo", 1, intType) });
    expect(set.isInclude("foo")).toBe(true);
    expect(set.isInclude("bar")).toBe(false);
  });
  it("treats an Object.prototype name as an ordinary absent attribute", () => {
    const set = new AttributeSet({});
    expect(set.isKey("toString")).toBe(false);
    expect(set.getAttribute("toString").value()).toBeNull();
    expect(set.getAttribute("constructor").value()).toBeNull();
  });

  it("stores __proto__ as an ordinary key", () => {
    const set = new AttributeSet({});
    const attr = Attribute.fromDatabase("__proto__", 1, typeRegistry.lookup("integer"));
    set.set("__proto__", attr);
    expect(set.isKey("__proto__")).toBe(true);
    expect(set.getAttribute("__proto__")).toBe(attr);
    expect(set.deepDup().isKey("__proto__")).toBe(true);
    expect(Object.hasOwn(set.except("foo"), "__proto__")).toBe(true);
  });
});

describe("AttributeSet#reverseMergeBang", () => {
  const integer = typeRegistry.lookup("integer");

  it("puts the target's new keys first, as Hash#reverse_merge! does", () => {
    const set = new AttributeSet({ foo: Attribute.fromDatabase("foo", 1, integer) });
    set.reverseMergeBang(
      new AttributeSet({
        bar: Attribute.fromDatabase("bar", 2, integer),
        foo: Attribute.fromDatabase("foo", 3, integer),
      }),
    );
    expect(set.keys()).toEqual(["bar", "foo"]);
    expect(set.fetchValue("foo")).toBe(1);
  });

  it("raises FrozenError on a frozen store", () => {
    const set = new AttributeSet({ foo: Attribute.fromDatabase("foo", 1, integer) }).freeze();
    expect(() => set.reverseMergeBang(new AttributeSet({}))).toThrow(FrozenError);
    expect(() => new AttributeSet({}).freeze().reverseMergeBang(new AttributeSet({}))).toThrow(
      FrozenError,
    );
  });
});

describe("AttributeSet over a LazyAttributeHash store", () => {
  const types = { name: new StringType() };

  it("keeps a LazyAttributeHash passed to the constructor", () => {
    const set = new AttributeSet(new LazyAttributeHash(types, { name: "Bob" }));
    expect(set.fetchValue("name")).toBe("Bob");
    expect(set.keys()).toEqual(["name"]);
  });

  it("fetch sends fetch to the LazyAttributeHash", () => {
    const set = new AttributeSet(new LazyAttributeHash(types, {}));
    const fallback = Attribute.null("wibble");
    expect(
      set.fetch(
        "wibble",
        block(() => fallback),
      ),
    ).toBe(fallback);
    expect(set.fetch("wibble", fallback)).toBe(fallback);
    expect(() => set.fetch("wibble")).toThrow(KeyError);
    expect(set.fetch("name").isInitialized()).toBe(false);
  });

  it("reverseMergeBang raises NoMethodError when either store is a LazyAttributeHash", () => {
    const set = new AttributeSet(new LazyAttributeHash(types, {}));
    expect(() => set.reverseMergeBang(new AttributeSet({}))).toThrow(NoMethodError);
    expect(() => new AttributeSet({}).reverseMergeBang(set)).toThrow(NoMethodError);
  });

  it("== compares LazyAttributeHash stores by their materialized attributes", () => {
    const set = new AttributeSet(new LazyAttributeHash(types, { name: "Bob" }));
    expect(set.equals(new AttributeSet(new LazyAttributeHash(types, { name: "Bob" })))).toBe(true);
    expect(set.equals(new AttributeSet(new LazyAttributeHash(types, { name: "Al" })))).toBe(false);
    expect(new AttributeSet({}).equals(new AttributeSet(new LazyAttributeHash({}, {})))).toBe(
      false,
    );
  });

  it("initializeClone keeps a frozen store frozen", () => {
    const set = new AttributeSet({
      foo: Attribute.fromDatabase("foo", 1, typeRegistry.lookup("integer")),
    }).freeze();
    const clone = Object.assign(Object.create(AttributeSet.prototype) as AttributeSet, set);
    clone.initializeClone(set);
    expect(() => clone.writeFromDatabase("foo", 2)).toThrow(FrozenError);
  });

  it("a Hash-held set, as Marshal.load answers one, transforms into a Hash", () => {
    const hash = new Hash<string, Attribute>();
    hash.set("foo", Attribute.fromDatabase("foo", "1", typeRegistry.lookup("integer")));
    const attributes = new AttributeSet(hash);

    const types = attributes.castTypes();
    expect(types).toBeInstanceOf(Hash);
    expect(hashAref(types, "foo")).toBeInstanceOf(IntegerType);
    expect(hashAref(attributes.valuesBeforeTypeCast(), "foo")).toBe("1");
    expect(hashAref(attributes.valuesForDatabase(), "foo")).toBe(1);
    expect(attributes.fetch("foo").value()).toBe(1);
    const seen: string[] = [];
    attributes.eachValue((attr) => seen.push(attr.name!));
    expect(seen).toEqual(["foo"]);
  });

  it("deep_dup shares an attribute of an immutable type and dups one of a mutable type", () => {
    const builder = new Builder({ foo: new IntegerType(), bar: new StringType() });
    const attributes = builder.buildFromDatabase({ foo: "1", bar: "2" });
    const dup = attributes.deepDup();

    expect(dup.getAttribute("foo")).toBe(attributes.getAttribute("foo"));
    expect(dup.getAttribute("bar")).not.toBe(attributes.getAttribute("bar"));
  });

  it("dup and clone copy the attributes, then run initialize_copy", () => {
    const copied: unknown[] = [];
    class Copied extends AttributeSet {
      initializeCopy(source: AttributeSet): void {
        copied.push(source);
      }
    }
    const attributes = new Copied({ foo: Attribute.fromDatabase("foo", "1", new IntegerType()) });

    for (const copy of [rbObjDup(attributes), rbObjClone(attributes)]) {
      copy.writeFromUser("foo", 2);
      expect(copy.fetchValue("foo")).toBe(2);
      expect(attributes.fetchValue("foo")).toBe(1);
    }
    expect(copied).toEqual([attributes, attributes]);
  });

  it("deep_dup dups a Proc default of an immutable type", () => {
    let calls = 0;
    const attributes = new AttributeSet({
      foo: new UserProvidedDefault("foo", () => ++calls, new IntegerType()),
    });

    expect(attributes.deepDup().fetchValue("foo")).toBe(1);
    expect(attributes.deepDup().fetchValue("foo")).toBe(2);
  });
});
