import { describe, it, expect } from "vitest";
import { ArgumentError } from "@blazetrails/activemodel";
import { rbCString } from "@blazetrails/ruby-compat/object";
import { ColumnSerializer } from "../../../lib/coders/column-serializer.js";
import { JSON as JsonCoder } from "../../../lib/coders/json.js";
import { SerializationTypeMismatch } from "../../../lib/errors.js";

describe("ColumnSerializerTest", () => {
  it("dump returns nil for nil", () => {
    const cs = new ColumnSerializer("attr", new JsonCoder());
    expect(cs.dump(null)).toBeNull();
  });

  it("dump serializes valid object", () => {
    const cs = new ColumnSerializer("attr", new JsonCoder());
    const result = cs.dump({ a: 1 });
    expect(typeof result).toBe("string");
  });

  it("load returns null for nil payload with Object class", () => {
    const cs = new ColumnSerializer("attr", new JsonCoder());
    expect(cs.load(null)).toBeNull();
  });

  it("dump and assert_valid_value accept primitives when no objectClass given", () => {
    const cs = new ColumnSerializer("attr", new JsonCoder());
    expect(() => cs.dump(1)).not.toThrow();
    expect(() => cs.dump("hello")).not.toThrow();
    expect(() => cs.assertValidValue(42, { action: "dump" })).not.toThrow();
    expect(() => cs.assertValidValue(true, { action: "dump" })).not.toThrow();
  });

  it("load returns new instance for nil payload with custom class", () => {
    class MyList {
      items: unknown[] = [];
    }
    const cs = new ColumnSerializer("attr", new JsonCoder(), MyList);
    const result = cs.load(null);
    expect(result).toBeInstanceOf(MyList);
  });

  it("assert_valid_value raises SerializationTypeMismatch on wrong class", () => {
    class MyList {
      items: unknown[] = [];
    }
    const cs = new ColumnSerializer("attr", new JsonCoder(), MyList);
    expect(() => cs.assertValidValue("not a list", { action: "dump" })).toThrow(
      SerializationTypeMismatch,
    );
  });

  it("check_arity_of_constructor raises for classes that throw during construction", () => {
    class ThrowsOnConstruct {
      constructor() {
        throw new Error("cannot construct without args");
      }
    }
    expect(() => new ColumnSerializer("attr", new JsonCoder(), ThrowsOnConstruct)).toThrow(
      "cannot construct without args",
    );

    class ThrowsArgumentErrorOnConstruct {
      constructor() {
        throw new ArgumentError("wrong number of arguments");
      }
    }
    expect(
      () => new ColumnSerializer("attr", new JsonCoder(), ThrowsArgumentErrorOnConstruct),
    ).toThrow(
      "Cannot serialize ThrowsArgumentErrorOnConstruct. Classes passed to `serialize` must have" +
        " a 0 argument constructor.",
    );
  });

  it("assert_valid_value accepts a primitive of the object class", () => {
    const cs = new ColumnSerializer("attr", new JsonCoder(), rbCString);
    expect(() => cs.assertValidValue("x", { action: "dump" })).not.toThrow();
    expect(() => cs.assertValidValue(1, { action: "dump" })).toThrow(SerializationTypeMismatch);
  });

  it("assert_valid_value accepts a primitive and a null-prototype object for Object", () => {
    const cs = new ColumnSerializer("attr", new JsonCoder());
    expect(() => cs.assertValidValue("x", { action: "dump" })).not.toThrow();
    expect(() => cs.assertValidValue(Object.create(null), { action: "dump" })).not.toThrow();
  });
});
