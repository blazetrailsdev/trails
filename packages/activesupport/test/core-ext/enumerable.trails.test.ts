import { describe, expect, it } from "vitest";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Tryable } from "../../lib/core-ext/object/try.js";
import "../../lib/core-ext/enumerable.js";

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
