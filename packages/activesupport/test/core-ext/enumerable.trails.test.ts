import { describe, expect, it } from "vitest";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Tryable } from "../../lib/core-ext/object/try.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { indexBy } from "../../lib/core-ext/enumerable.js";

describe("Enumerable#maximum through send and try", () => {
  class Payment {
    constructor(readonly price: number) {}
  }
  const payments = [new Payment(5), new Payment(15), new Payment(10)];

  it("answers respond_to? and send for an Array and a Set", () => {
    expect(rbObjRespondTo(payments, "maximum")).toBe(true);
    expect(rbFSend(payments, "maximum", "price")).toBe(15);
    expect(rbFSend(new Set(payments), "maximum", "price")).toBe(15);
    expect(rbFSend([], "maximum", "price")).toBeNull();
  });

  it("is not defined on a receiver that does not include Enumerable", () => {
    expect(rbObjRespondTo(payments[0], "maximum")).toBe(false);
    expect(Tryable.try(payments[0], "maximum", "price")).toBeNull();
  });

  it("try reaches it on an Array of records", () => {
    expect(Tryable.try(payments, "maximum", "price")).toBe(15);
  });
});

describe("indexBy", () => {
  it("keeps insertion order for integer-like string keys", () => {
    const indexed = indexBy([10, 2, 1], (n) => String(n));
    expect([...indexed.keys()]).toEqual(["10", "2", "1"]);
    expect(indexed.get("2")).toBe(2);
  });

  it("answers an empty Hash for an empty collection", () => {
    const indexed = indexBy([] as string[], (s) => s);
    expect(indexed).toBeInstanceOf(Hash);
    expect(indexed.size).toBe(0);
  });
});
