import { describe, it, expect } from "vitest";
import * as Types from "../../lib/index.js";

const type = new Types.BooleanType();
const binary = (value: string) => new TextEncoder().encode(value);

describe("BooleanType", () => {
  for (const method of ["cast", "deserialize"] as const) {
    it(`${method} matches a binary String against FALSE_VALUES`, () => {
      for (const value of ["0", "f", "F", "false", "FALSE", "off", "OFF"]) {
        expect(type[method](binary(value))).toBe(false);
      }
    });

    it(`${method} answers null for an empty binary String`, () => {
      expect(type[method](binary(""))).toBeNull();
    });

    it(`${method} answers true for any other binary String`, () => {
      for (const value of [
        "1",
        "t",
        "true",
        "on",
        " ",
        "\u0000",
        "f ",
        "é",
        ":f",
        ":0",
        ":false",
        ":off",
      ]) {
        expect(type[method](binary(value))).toBe(true);
      }
      expect(type[method](new Uint8Array([0xff]))).toBe(true);
    });
  }

  it("cast tells a Symbol from the String that spells it with a colon", () => {
    for (const name of ["0", "f", "F", "false", "FALSE", "off", "OFF"]) {
      expect(type.cast(Symbol.for(name))).toBe(false);
      expect(type.cast(`:${name}`)).toBe(true);
    }
  });

  it("cast answers false for a bigint zero", () => {
    expect(type.cast(0n)).toBe(false);
    expect(type.cast(1n)).toBe(true);
  });
});
