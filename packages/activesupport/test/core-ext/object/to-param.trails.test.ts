import { describe, expect, it } from "vitest";
import { toParam, toQuery } from "../../../lib/index.js";

describe("toParam on a colon-spelled Symbol", () => {
  it("renders the Symbol's name, as Symbol#to_param is to_s", () => {
    expect(toParam(":b")).toBe("b");
    expect(toParam([":a", "b"])).toBe("a/b");
    expect(toQuery({ ":k": ":v" })).toBe("k=v");
  });
});

describe("toParam of an object literal", () => {
  it("asks an object literal for its own toParam", () => {
    expect(toParam({ toParam: () => "42" })).toBe("42");
  });
});
