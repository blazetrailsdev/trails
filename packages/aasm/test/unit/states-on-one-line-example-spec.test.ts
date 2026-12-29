/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { StatesOnOneLineExample } from "../models/states-on-one-line-example.js";
import "../test-helper.js";

describe("StatesOnOneLineExample", () => {
  let example: any;
  beforeEach(() => {
    example = new StatesOnOneLineExample();
  });
  describe("on initialize", () => {
    it("should be in the initial state", async () => {
      expect(example.aasm("one_line").currentState).toBe("initial");
    });
  });

  describe("states", () => {
    it("should have all 3 states defined", async () => {
      expect(
        example
          .aasm("one_line")
          .states()
          .map((s: any) => s.name),
      ).toEqual(["initial", "first", "second"]);
    });
  });
});
