import { describe, expect, it } from "vitest";
import { PG } from "../lib/index.js";

describe("PG::TextDecoder bodies", () => {
  it("Integer decodes past Number.MAX_SAFE_INTEGER as a bigint", () => {
    const dec = new PG.TextDecoder.Integer();
    expect(dec.decode("123")).toBe(123);
    expect(dec.decode("-123")).toBe(-123);
    expect(dec.decode("-0")).toBe(0);
    expect(dec.decode("9007199254740993")).toBe(9007199254740993n);
    expect(dec.decode("-9223372036854775808")).toBe(-9223372036854775808n);
  });

  it("Integer falls back to rb_cstr2inum's lenient parse", () => {
    const dec = new PG.TextDecoder.Integer();
    expect(dec.decode(" 42")).toBe(42);
    expect(dec.decode("abc")).toBe(0);
  });

  it("Float decodes NaN and the infinities", () => {
    const dec = new PG.TextDecoder.Float();
    expect(dec.decode("NaN")).toBeNaN();
    expect(dec.decode("Infinity")).toBe(Infinity);
    expect(dec.decode("-Infinity")).toBe(-Infinity);
    expect(dec.decode("-1.5")).toBe(-1.5);
  });

  it("Timestamp passes infinity and -infinity through as strings", () => {
    const dec = new PG.TextDecoder.TimestampUtc();
    expect(dec.decode("infinity")).toBe("infinity");
    expect(dec.decode("-infinity")).toBe("-infinity");
    expect(dec.decode("2016-01-02 23:23:59x")).toBe("2016-01-02 23:23:59x");
  });

  it("Timestamp decodes fractions and offsets field by field", () => {
    const dec = new PG.TextDecoder.TimestampWithTimeZone();
    const t = dec.decode("2016-01-02 23:23:59.123456789-04:30") as {
      utcOffset: number;
      nsec: number;
    };
    expect(t.utcOffset).toBe(-(4 * 3600 + 30 * 60));
    expect(t.nsec).toBe(123456789);
  });

  it("Timestamp decodes the same epoch as Date.UTC on either side of a month, leap day and era", () => {
    const dec = new PG.TextDecoder.TimestampUtc();
    for (const [year, mon, day] of [
      [100, 1, 1],
      [1600, 2, 28],
      [1600, 2, 29],
      [1900, 3, 1],
      [1969, 12, 31],
      [1970, 1, 1],
      [2000, 2, 29],
      [2024, 2, 28],
      [2024, 2, 30],
      [2024, 3, 1],
      [2399, 12, 28],
      [2400, 3, 1],
      [2024, 0, 15],
      [2024, 13, 1],
      [2024, 99, 99],
      [9999, 12, 31],
    ]) {
      const pad = (n: number, width: number) => String(n).padStart(width, "0");
      const t = dec.decode(`${pad(year, 4)}-${pad(mon, 2)}-${pad(day, 2)} 23:59:58`) as {
        toI(): number;
      };
      expect(t.toI()).toBe(Date.UTC(year, mon - 1, day, 23, 59, 58) / 1000);
    }
  });

  it("Timestamp decodes the years Date.UTC cannot, across PostgreSQL's timestamp range", () => {
    const dec = new PG.TextDecoder.TimestampUtc();
    for (const [string, epoch] of [
      ["294276-12-31 00:00:00", 9224317929600],
      ["0099-01-01 00:00:00", -59042995200],
      ["0044-03-15 00:00:00 BC", -63517824000],
    ] as const) {
      expect((dec.decode(string) as { toI(): number }).toI()).toBe(epoch);
    }
  });
});
