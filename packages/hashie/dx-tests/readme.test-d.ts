import { Hashie } from "@blazetrails/hashie";
import { describe, expectTypeOf, it } from "vitest";

describe("Mash", () => {
  const mash = new Hashie.Mash({ name: "My Mash" });

  it("reads any key", () => {
    expectTypeOf(mash.name).toBeAny();
    expectTypeOf(mash.isKey("name")).toEqualTypeOf<boolean>();
  });

  it("merges into its own class", () => {
    class Settings extends Hashie.Mash {}
    expectTypeOf(new Settings().merge({ a: 1 })).toEqualTypeOf<Settings>();
    expectTypeOf(Settings.get({ a: 1 })).toEqualTypeOf<Settings>();
  });

  it("rejects a source that is not a hash", () => {
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'each_pair' for an Integer
    new Hashie.Mash(1);
  });
});
