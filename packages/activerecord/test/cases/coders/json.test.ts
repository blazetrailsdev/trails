import { describe, it, expect } from "vitest";
import { Hash, hashAset } from "@blazetrails/ruby-compat/hash";
import { JSON } from "../../../lib/coders/json.js";

describe("JSONTest", () => {
  it("returns nil if empty string given", () => {
    const coder = new JSON();
    expect(coder.load("")).toBeNull();
  });

  it("returns nil if nil given", () => {
    const coder = new JSON();
    expect(coder.load(null)).toBeNull();
  });

  it("coder with symbolize names", () => {
    const coder = new JSON({ decodeOptions: { symbolizeNames: true } });
    const expected = new Hash();
    hashAset(expected, Symbol.for("foo"), "bar");
    expect(coder.load('{"foo":"bar"}')).toEqual(expected);
  });

  it("dump does not html escape", () => {
    const coder = new JSON();
    expect(coder.dump({ k: "<>&" })).toBe('{"k":"<>&"}');
  });

  it("dump with encode options", () => {
    const coder = new JSON({ encodeOptions: { escape: true } });
    expect(coder.dump({ k: "<>&" })).toBe('{"k":"\\u003c\\u003e\\u0026"}');
  });
});
