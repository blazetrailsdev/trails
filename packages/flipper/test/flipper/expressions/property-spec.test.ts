import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.Property;

describe("Flipper::Expressions::Property", () => {
  describe("#call", () => {
    it("returns value for property key", () => {
      const context = { properties: { flipper_id: "User;1" } };
      expect(describedClass.call("flipper_id", { context })).toEqual("User;1");
    });

    it("returns nil if key not found in properties", () => {
      const context = { properties: {} };
      expect(describedClass.call("flipper_id", { context })).toBeNull();
    });
  });
});
