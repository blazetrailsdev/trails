import { afterEach, describe, expect, it } from "vitest";
import { Attributes } from "../../lib/ruby-saml/attributes.js";

const build = () => new Attributes({ one: ["1"], many: ["a", "b"], none: [], nil: [null] });

describe("OneLogin::RubySaml::Attributes", () => {
  afterEach(() => {
    Attributes.singleValueCompatibility = true;
  });

  it("answers the first value, or every one", () => {
    const attributes = build();
    const names = ["one", "many", "none", "nil", "absent", "toString"];
    expect(names.map((name) => attributes.get(name))).toEqual(["1", "a", null, null, null, null]);
    expect(names.map((name) => attributes.single(name))).toEqual(
      names.map((name) => attributes.get(name)),
    );
    expect(names.map((name) => attributes.multi(name))).toEqual([
      ["1"],
      ["a", "b"],
      [],
      [null],
      null,
      null,
    ]);
    Attributes.singleValueCompatibility = false;
    expect(attributes.get("many")).toEqual(["a", "b"]);
  });

  it("is written and added to", () => {
    const attributes = build();
    attributes.set("one", "raw");
    attributes.add("many", ["c"]);
    attributes.add("new");
    expect([attributes.get("one"), attributes.multi("many"), attributes.multi("new")]).toEqual([
      "raw",
      ["a", "b", "c"],
      [],
    ]);
    expect([attributes.isInclude("new"), attributes.isInclude("absent")]).toEqual([true, false]);
  });

  it("is fetched by name or pattern", () => {
    const attributes = build();
    expect([attributes.fetch("many"), attributes.fetch(/an/g), attributes.fetch(/zz/)]).toEqual([
      "a",
      "a",
      null,
    ]);
  });

  it("walks every name with its values", () => {
    const attributes = build();
    const seen: unknown[] = [];
    attributes.each((name, values) => seen.push([name, values]));
    expect(seen).toEqual([...attributes]);
    expect(seen).toEqual(Object.entries(attributes.all()));
    expect(seen).toHaveLength(4);
  });
});
