import { describe, it, expect } from "vitest";
import { assertNil } from "@blazetrails/activesupport/testing/assertions";
import * as Types from "../../lib/index.js";

describe("BooleanTest", () => {
  it("type cast boolean", () => {
    const type = new Types.BooleanType();
    assertNil(type.cast(""));
    assertNil(type.cast(null));

    expect(type.cast(true)).toBeTruthy();
    expect(type.cast(1)).toBeTruthy();
    expect(type.cast("1")).toBeTruthy();
    expect(type.cast("t")).toBeTruthy();
    expect(type.cast("T")).toBeTruthy();
    expect(type.cast("true")).toBeTruthy();
    expect(type.cast("TRUE")).toBeTruthy();
    expect(type.cast("on")).toBeTruthy();
    expect(type.cast("ON")).toBeTruthy();
    expect(type.cast(" ")).toBeTruthy();
    expect(type.cast("　\r\n")).toBeTruthy();
    expect(type.cast("\u0000")).toBeTruthy();
    expect(type.cast("SOMETHING RANDOM")).toBeTruthy();
    expect(type.cast(Symbol.for("1"))).toBeTruthy();
    expect(type.cast(Symbol.for("t"))).toBeTruthy();
    expect(type.cast(Symbol.for("T"))).toBeTruthy();
    expect(type.cast(Symbol.for("true"))).toBeTruthy();
    expect(type.cast(Symbol.for("TRUE"))).toBeTruthy();
    expect(type.cast(Symbol.for("on"))).toBeTruthy();
    expect(type.cast(Symbol.for("ON"))).toBeTruthy();

    expect(type.cast(false)).toEqual(false);
    expect(type.cast(0)).toEqual(false);
    expect(type.cast("0")).toEqual(false);
    expect(type.cast("f")).toEqual(false);
    expect(type.cast("F")).toEqual(false);
    expect(type.cast("false")).toEqual(false);
    expect(type.cast("FALSE")).toEqual(false);
    expect(type.cast("off")).toEqual(false);
    expect(type.cast("OFF")).toEqual(false);
    expect(type.cast(Symbol.for("0"))).toEqual(false);
    expect(type.cast(Symbol.for("f"))).toEqual(false);
    expect(type.cast(Symbol.for("F"))).toEqual(false);
    expect(type.cast(Symbol.for("false"))).toEqual(false);
    expect(type.cast(Symbol.for("FALSE"))).toEqual(false);
    expect(type.cast(Symbol.for("off"))).toEqual(false);
    expect(type.cast(Symbol.for("OFF"))).toEqual(false);
  });
});
