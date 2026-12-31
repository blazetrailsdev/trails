import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const describedClass = Flipper.GateValues;

describe("Flipper::GateValues", () => {
  for (const [value, expected] of [
    [null, false],
    ["", false],
    [0, false],
    [1, true],
    ["0", false],
    ["1", true],
    [true, true],
    [false, false],
    ["true", true],
    ["false", false],
  ]) {
    describe(`with ${rbInspect(value)} boolean`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(new describedClass({ boolean: value }).boolean).toBe(expected);
      });
    });
  }

  for (const [value, expected] of [
    [null, 0],
    ["", 0],
    [0, 0],
    [1, 1],
    ["1", 1],
    ["99", 99],
  ]) {
    describe(`with ${rbInspect(value)} percentage of time`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(new describedClass({ percentage_of_time: value }).percentageOfTime).toBe(expected);
      });
    });
  }

  for (const [value, expected] of [
    [null, 0],
    ["", 0],
    [0, 0],
    [1, 1],
    ["1", 1],
    ["99", 99],
  ]) {
    describe(`with ${rbInspect(value)} percentage of actors`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(new describedClass({ percentage_of_actors: value }).percentageOfActors).toBe(
          expected,
        );
      });
    });
  }

  for (const [value, expected] of [
    [null, new Set()],
    ["", new Set()],
    [new Set([1, 2]), new Set([1, 2])],
    [[1, 2], new Set([1, 2])],
  ] as [never, Set<unknown>][]) {
    describe(`with ${rbInspect(value)} actors`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(new describedClass({ actors: value }).actors).toEqual(expected);
      });
    });
  }

  for (const [value, expected] of [
    [null, new Set()],
    ["", new Set()],
    [new Set(["admins", "preview_features"]), new Set(["admins", "preview_features"])],
    [["admins", "preview_features"], new Set(["admins", "preview_features"])],
  ] as [never, Set<unknown>][]) {
    describe(`with ${rbInspect(value)} groups`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(new describedClass({ groups: value }).groups).toEqual(expected);
      });
    });
  }

  it("raises argument error for percentage of time value that cannot be converted to an integer", () => {
    expect(() => new describedClass({ percentage_of_time: ["asdf"] })).toThrow(
      new ArgumentError('["asdf"] cannot be converted to a number'),
    );
  });

  it("raises argument error for percentage of actors value that cannot be converted to an int", () => {
    expect(() => new describedClass({ percentage_of_actors: ["asdf"] })).toThrow(
      new ArgumentError('["asdf"] cannot be converted to a number'),
    );
  });

  it("raises argument error for actors value that cannot be converted to a set", () => {
    expect(() => new describedClass({ actors: "asdf" })).toThrow(
      new ArgumentError('"asdf" cannot be converted to a set'),
    );
  });

  it("raises argument error for groups value that cannot be converted to a set", () => {
    expect(() => new describedClass({ groups: "asdf" })).toThrow(
      new ArgumentError('"asdf" cannot be converted to a set'),
    );
  });
});
