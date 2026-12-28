import { Time } from "@blazetrails/date";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.Now;

describe("Flipper::Expressions::Now", () => {
  describe("#call", () => {
    it("returns current time", () => {
      expect(describedClass.call().toF()).toBeWithinDelta(Time.now().utc().toF(), 2);
    });

    it("defaults to UTC", () => {
      expect(describedClass.call().zone).toEqual("UTC");
    });
  });
});
