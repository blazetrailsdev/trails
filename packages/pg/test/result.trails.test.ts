import { describe, expect, it } from "vitest";
import { IndexError } from "@blazetrails/ruby-compat";
import type pg from "pg";
import { PG } from "../lib/index.js";

describe("PG::Result", () => {
  const native = {
    command: "SELECT",
    rowCount: 2,
    oid: 0,
    fields: [{ name: "n", dataTypeID: 23, dataTypeModifier: -1 }],
    rows: [["1"], ["2"]],
  } as unknown as ConstructorParameters<typeof PG.Result>[0];

  it("each without a block returns an enumerator sized by ntuples", () => {
    const enumerator = new PG.Result(native).each();
    expect(enumerator.size()).toBe(2);
    expect(enumerator.toA()).toEqual([{ n: "1" }, { n: "2" }]);
  });

  it("raises result has been cleared from a reader after clear", () => {
    const res = new PG.Result(native);
    res.clear();
    expect(res.isCleared()).toBe(true);
    for (const read of [
      () => res.ntuples(),
      () => res.nfields(),
      () => res.values(),
      () => res.fields(),
      () => res.getvalue(0, 0),
      () => res.getvalue(-1, 0),
      () => res.ftype(-1),
      () => res.ftype(null as never),
      () => res.fmod(-1),
      () => res.get(0),
      () => res.get(null as never),
      () => res.resultStatus(),
    ]) {
      expect(read).toThrow(new PG.Error("result has been cleared"));
    }
    expect(res.inspect()).toMatch(/cleared/);
  });

  it("ftype, fmod and getvalue truncate a Float index, as NUM2INT does", () => {
    const res = new PG.Result(native);
    expect(res.ftype(0.5)).toBe(23);
    expect(res.fmod(0.5)).toBe(-1);
    expect(res.getvalue(1.5, 0.5)).toBe("2");
    expect(() => res.ftype(1.5)).toThrow("invalid field number 1");
    expect(() => res.ftype(null as never)).toThrow("no implicit conversion from nil to integer");
  });

  it("keeps one TextEncoder and TextDecoder module object", () => {
    const textEncoder = PG.TextEncoder;
    expect(PG.TextEncoder).toBe(textEncoder);
    expect(textEncoder.Array).toBeTypeOf("function");
    expect(PG.TextDecoder.Array).toBeTypeOf("function");
  });
});

describe("PG::Result#[]", () => {
  it("returns tuple n as a hash, and raises IndexError out of range", () => {
    const res = new PG.Result({
      command: "SELECT",
      rowCount: 2,
      oid: 0,
      fields: [{ name: "foo", dataTypeID: 25, dataTypeModifier: -1 }],
      rows: [["bar"], ["bar2"]],
    } as unknown as pg.QueryResult);
    expect(res.get(1)).toEqual({ foo: "bar2" });
    expect(() => res.get(2)).toThrow(IndexError);
    expect(() => res.get(-1)).toThrow("Index -1 is out of range");
    expect(res.get(1.5)).toEqual({ foo: "bar2" });
    expect(() => res.get(null as never)).toThrow("no implicit conversion from nil to integer");
  });
});
