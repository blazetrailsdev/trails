/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { EventWithKeywordArguments } from "../models/event-with-keyword-arguments.js";
import "../test-helper.js";

describe("EventWithKeywordArguments", () => {
  let example: any;
  beforeEach(() => {
    example = new EventWithKeywordArguments();
  });

  describe("when using required keyword arguments", () => {
    it("works with required keyword argument", async () => {
      expect(await example.close({ key: 1 })).toBeTruthy();
    });

    it("works when required keyword argument is nil", async () => {
      expect(await example.close({ key: null })).toBeTruthy();
    });

    it("fails when the required keyword argument is not provided", async () => {
      await expect(example.close()).rejects.toThrow(TypeError);
    });
  });

  describe("when mixing positional and keyword arguments", () => {
    it("works with defined keyword arguments", async () => {
      expect(await example.anotherClose(1, { key: 2 })).toBeTruthy();
    });

    it("works when optional keyword argument is nil", async () => {
      expect(await example.anotherClose(1, { key: null })).toBeTruthy();
    });

    it("works when optional keyword argument is not provided", async () => {
      expect(await example.anotherClose(1)).toBeTruthy();
    });
  });
});
