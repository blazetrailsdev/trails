import { describe, it, expect, expectTypeOf } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { Psych } from "@blazetrails/ruby-compat/psych";
import { HashWithIndifferentAccess, withIndifferentAccess } from "@blazetrails/activesupport";
import { assertEqual } from "@blazetrails/activesupport/testing/assertions";
import {
  Parameters,
  UnpermittedParameters,
} from "../../../lib/action-controller/metal/strong-parameters.js";

describe("Parameters#unpermitted_parameters!", () => {
  it("raises on_unpermitted: :raise regardless of the class default", () => {
    const params = new Parameters({ name: "John", admin: true });
    expect(() =>
      params.unpermittedParametersBang(new Parameters({ name: "John" }), {
        onUnpermitted: "raise",
      }),
    ).toThrow(new UnpermittedParameters(["admin"]).message);
  });
});

describe("Parameters#expect types", () => {
  const params = new Parameters({
    id: "1",
    post: { title: "Hi", body: "There" },
    comment: { text: "ok" },
  });

  it("a single hash filter returns the permitted Parameters", () => {
    const post = params.expect({ post: ["title", "body"] });
    expectTypeOf(post).toEqualTypeOf<Parameters>();
    expect(post).toBeInstanceOf(Parameters);
    expect(post.isPermitted()).toBe(true);
    expectTypeOf(params.expectBang({ post: ["title"] })).toEqualTypeOf<Parameters>();
  });

  it("a hash naming several keys returns one Parameters per key", () => {
    const values = params.expect({ post: ["title"], comment: ["text"] });
    expectTypeOf(values).toEqualTypeOf<Parameters[]>();
    expect(values).toHaveLength(2);
  });

  it("several scalar keys return one value per key", () => {
    const values = params.expect("id", "id");
    expectTypeOf(values).toEqualTypeOf<unknown[]>();
    expect(values).toEqual(["1", "1"]);
  });

  it("an array of keys is flattened as Rails' filters.flatten", () => {
    expectTypeOf(params.expect(["id", "id"])).toEqualTypeOf<unknown[]>();
    expectTypeOf(params.expect(["id"])).toBeUnknown();
    expectTypeOf(params.expectBang(["id", "id"])).toEqualTypeOf<unknown[]>();
    expect(params.expect(["id", "id"])).toEqual(["1", "1"]);
    expect(params.expect(["id"])).toBe("1");
    expect(params.expect({ post: ["title"] }, ["id"])).toHaveLength(2);
    const permitted = params.permit("id", ["id", [{ post: ["title"] }]]);
    expect(permitted.get("id")).toBe("1");
    expect((permitted.get("post") as Parameters).get("title")).toBe("Hi");
  });

  it("array and array-of-hashes filters fall through to the untyped overload", () => {
    const withTags = new Parameters({
      post: { title: "Hi" },
      tags: ["a"],
      comments: [{ text: "ok" }],
    });
    expectTypeOf(withTags.expect({ tags: [] })).toBeUnknown();
    expectTypeOf(withTags.expect({ comments: [["text"]] })).toBeUnknown();
    expectTypeOf(withTags.expect({ post: ["title"], tags: [] })).toBeUnknown();
    expect(withTags.expect({ tags: [] })).toEqual(["a"]);
  });

  it("a scalar key returns the scalar", () => {
    const id = params.expect("id");
    expectTypeOf(id).toBeUnknown();
    expect(id).toBe("1");
  });
});

describe("ActionController::Parameters", () => {
  it("hashes by class, content and permitted flag, whatever the insertion order", () => {
    const left = new Parameters({ a: "1", b: "2" });
    const right = new Parameters({ b: "2", a: "1" });
    expect(left.eql(right)).toBe(true);
    expect(left.hash()).toBe(right.hash());
    expect(left.hash()).not.toBe(new Parameters({ a: "1", b: "3" }).hash());
    expect(left.hash()).not.toBe(new Parameters({ a: "1", b: "2" }).permitBang().hash());
  });

  it("binds each alias_method name to its original's function", () => {
    const proto = Parameters.prototype;
    expect(proto.hasKey).toBe(proto.include);
    expect(proto.isKey).toBe(proto.include);
    expect(proto.member).toBe(proto.include);
    expect(proto.toParam).toBe(proto.toQuery);
    expect(proto.toUnsafeHash).toBe(proto.toUnsafeH);
    expect(proto.each).toBe(proto.eachPair);
    expect(proto.without).toBe(proto.except);
    expect(proto.keepIf).toBe(proto.selectBang);
    expect(proto.deleteIf).toBe(proto.rejectBang);
    expect(proto.withDefaults).toBe(proto.reverseMerge);
    expect(proto.withDefaultsBang).toBe(proto.reverseMergeBang);
    expect(new Parameters({ a: 1 }).include("toString")).toBe(false);
    expect(new Parameters({ a: 1 }).exclude("toString")).toBe(true);
    expect(new Parameters({ a: 1 }).exclude("a")).toBe(false);
  });

  it("aliases required to require", () => {
    const params = new Parameters({ person: { name: "Francesco" } });
    expect(Parameters.prototype.required).toBe(Parameters.prototype.require);
    expect((params.required("person") as Parameters).get("name")).toBe("Francesco");
    expect(() => params.required("missing")).toThrow(
      "param is missing or the value is empty or invalid: missing",
    );
  });

  it("dups through initialize_copy, sharing nested values but not the top-level hash", () => {
    const params = new Parameters({ person: { name: "Francesco" }, tags: ["a"] });
    const person = params.get("person");
    for (const dupped of [rbObjDup(params), params.stringifyKeys()]) {
      expect(dupped.get("person")).toBe(person);
      dupped.set("extra", "1");
      expect(params.hasKey("extra")).toBe(false);
    }
  });

  it("initializes from each coder tag and encodes parameters and permitted", () => {
    const allocate = (tag: string, map: Record<string, unknown>) => {
      const params = Object.create(Parameters.prototype) as Parameters;
      params.initWith(Object.assign(new Psych.Coder(tag), map));
      return params;
    };

    const legacy = allocate("!ruby/hash:ActionController::Parameters", { key: ":value" });
    expect([legacy.get("key"), legacy.isPermitted()]).toEqual([":value", false]);

    const withIvars = allocate("!ruby/hash-with-ivars:ActionController::Parameters", {
      elements: new Hash().set("key", ":value"),
      ivars: new Hash().set(":@permitted", true),
    });
    expect([withIvars.get("key"), withIvars.isPermitted()]).toEqual([":value", true]);

    const object = allocate("!ruby/object:ActionController::Parameters", {
      parameters: withIndifferentAccess({ key: ":value" }),
      permitted: true,
    });
    expect([object.get("key"), object.isPermitted()]).toEqual([":value", true]);

    const coder = new Psych.Coder(null);
    object.encodeWith(coder);
    expect(coder["parameters"]).toBeInstanceOf(HashWithIndifferentAccess);
    expect(JSON.parse(JSON.stringify({ ...coder }))).toEqual({
      parameters: { key: ":value" },
      permitted: true,
    });
  });
});

describe("Parameters#extract_value", () => {
  it("splits as String#split does and sends split to a non-String value", () => {
    const params = new Parameters({ words: "a  b", id: "1x2", count: 42 });
    expect(params.extractValue("words", { delimiter: " " })).toEqual(["a", "b"]);
    expect(params.extractValue("id", { delimiter: /x/ })).toEqual(["1", "2"]);
    expect(() => params.extractValue("count")).toThrow(NoMethodError);
  });
});

describe("Parameters#dig", () => {
  it("raises ArgumentError when given no keys", () => {
    expect(() => new Parameters({ a: "1" }).dig()).toThrow(ArgumentError);
  });
});

describe("Parameters#deep_transform_keys", () => {
  it("transforms a hash pushed onto a stored array", () => {
    const params = new Parameters({ list: [{ a: "1" }] });
    (params.get("list") as unknown[]).push({ b: "2" });
    assertEqual(
      { LIST: [{ A: "1" }, { B: "2" }] },
      params.deepTransformKeys((key) => key.toUpperCase()).toUnsafeH(),
    );
  });
});

describe("Parameters#fetch with a hash default", () => {
  it("answers Parameters for an absent key or a stored hash, and a stored scalar unchanged", () => {
    const params = new Parameters({ post: { title: "x" }, name: "y" });
    expectTypeOf(params.fetch("post", {})).toEqualTypeOf<unknown>();
    expect(params.fetch("post", {})).toBeInstanceOf(Parameters);
    expect(params.fetch("missing", {})).toBeInstanceOf(Parameters);
    expect(params.fetch("name", {})).toBe("y");
  });
});

describe("Parameters#permit types", () => {
  const params = new Parameters<{
    post: { title: string; body: string; tags: string[] };
  }>({ post: { title: "Hi", body: "There", tags: ["a"] } });

  it("a literal permit is keyed by the permitted names", () => {
    const post = params.require("post").permit("title");
    expectTypeOf(post.get("title")).toEqualTypeOf<string>();
    // @ts-expect-error body was not permitted
    post.get("body");
    expect(post.get("title")).toBe("Hi");
    const unpermitted: string = "body";
    expect(post.get(unpermitted)).toBeUndefined();
  });

  it("an empty array filter types the key as an array", () => {
    const post = params.require("post").permit("title", { tags: [] });
    expectTypeOf(post.get("tags")).toEqualTypeOf<string[]>();
    expectTypeOf(new Parameters().permit({ tags: [] }).get("tags")).toEqualTypeOf<unknown[]>();
    expect(post.get("tags")).toEqual(["a"]);
  });
});

describe("Parameters#permit with a Symbol value", () => {
  it("takes a Hash with Symbol keys", () => {
    const params = new Parameters(new Hash().set(Symbol.for("name"), "Ann") as never);
    expect(params.get("name")).toBe("Ann");
  });

  it("keeps it, as Rails' PERMITTED_SCALAR_TYPES does", () => {
    const params = new Parameters({ format: Symbol.for("json"), text: ":json" });
    expect(params.permit("format", "text").toH().toHash()).toEqual({
      format: Symbol.for("json"),
      text: ":json",
    });
  });
});
