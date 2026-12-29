import { EoTime, EtOrbi } from "@blazetrails/et-orbi";
import { describe, expectTypeOf, it } from "vitest";

describe("EtOrbi", () => {
  it("makes a time with its zone", () => {
    expectTypeOf(EtOrbi.now()).toEqualTypeOf<EoTime>();
    expectTypeOf(EtOrbi.parse("2016-11-01 12:30:09 Asia/Singapore")).toEqualTypeOf<EoTime>();
    expectTypeOf(EtOrbi.makeTime(0, "UTC")).toEqualTypeOf<EoTime>();
    expectTypeOf(new EoTime(0, "UTC").strftime("%F")).toEqualTypeOf<string>();
  });

  it("rejects a string to parse that is not one", () => {
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'split' for an Integer
    EtOrbi.parse(1);
  });
});
