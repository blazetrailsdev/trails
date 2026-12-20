import { describe, expect, it } from "vitest";
import { rbStrBytesize } from "../../lib/string/byte-methods.js";
import { strNew } from "../../lib/string/bytes.js";

describe("rbStrBytesize", () => {
  it("counts an invalid byte carried as a lone surrogate as one byte", () => {
    expect(rbStrBytesize(strNew([0xc3, 0x28]))).toBe(2);
    expect(rbStrBytesize(strNew([0x6b, 0xff, 0x00]))).toBe(3);
  });
});
