import { describe, it, expect } from "vitest";
import { bytes, strNew } from "../../lib/string/bytes.js";

describe("strNew", () => {
  it("decodes an empty input to an empty string", () => {
    expect(strNew([])).toBe("");
  });

  it("decodes valid runs around invalid bytes", () => {
    expect(strNew([0x61, 0xc3, 0xa9, 0xff, 0x62, 0x63])).toBe("aé\udcffbc");
    expect(strNew([0xff, 0x61])).toBe("\udcffa");
    expect(strNew([0x61, 0xff])).toBe("a\udcff");
  });

  it("keeps a BOM wherever it falls, as rb_str_new does", () => {
    expect(strNew([0xef, 0xbb, 0xbf, 0x61])).toBe("﻿a");
    expect(strNew([0x61, 0xef, 0xbb, 0xbf, 0x62])).toBe("a﻿b");
    expect(strNew([0xff, 0xef, 0xbb, 0xbf, 0x62])).toBe("\udcff﻿b");
  });

  it("decodes two, three and four byte sequences around an invalid byte", () => {
    const list = [0xc3, 0xa9, 0xe2, 0x82, 0xac, 0xff, 0xf0, 0x9f, 0x98, 0x80];
    expect(strNew(list)).toBe("é€\udcff😀");
    expect(strNew(Uint8Array.from(list))).toBe("é€\udcff😀");
  });

  it("tells a stored U+FFFD from an invalid byte", () => {
    expect(strNew(Uint8Array.of(0xef, 0xbf, 0xbd))).toBe("\ufffd");
    expect(strNew(Uint8Array.of(0xef, 0xbf, 0xbd, 0xff))).toBe("\ufffd\udcff");
  });

  it("carries each byte of an ill-formed sequence", () => {
    expect(strNew(Uint8Array.of(0xed, 0xa0, 0x80, 0xc0, 0x80, 0xe2, 0x82))).toBe(
      "\udced\udca0\udc80\udcc0\udc80\udce2\udc82",
    );
  });

  it("round-trips a binary string longer than one chunk through bytes", () => {
    const list = Uint8Array.from({ length: 40_000 }, (_, i) => (i * 167 + (i >> 8)) & 0xff);
    expect(bytes(strNew(list))).toEqual(Array.from(list));
    const pair = "a".repeat(8190) + "\udcff😀b";
    expect(strNew(bytes(pair))).toBe(pair);
  });
});
