import { describe, expect, it } from "vitest";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { toParam, toQuery } from "../../../lib/index.js";

describe("toParam on a Symbol", () => {
  it("renders the Symbol's name, as Symbol#to_param is to_s", () => {
    expect(toParam(Symbol.for("b"))).toBe("b");
    expect(toParam([Symbol.for("a"), "b"])).toBe("a/b");
    expect(toParam([":a", "b"])).toBe(":a/b");
    expect(toQuery(new Hash().set(Symbol.for("k"), Symbol.for("v")) as never)).toBe("k=v");
  });
});

describe("toParam of an object literal", () => {
  it("asks an object literal for its own toParam", () => {
    expect(toParam({ toParam: () => "42" })).toBe("42");
  });
});
