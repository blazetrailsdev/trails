import { GlobalID, SignedGlobalID } from "@blazetrails/globalid";
import { describe, expectTypeOf, it } from "vitest";

class Person {
  id = 1;
}

describe("GlobalID", () => {
  it("is created from a model, and names it", () => {
    const gid = GlobalID.create(new Person(), { app: "bcx" });
    expectTypeOf(gid).toEqualTypeOf<GlobalID>();
    expectTypeOf(gid.modelName).toEqualTypeOf<string>();
    expectTypeOf(gid.modelId).toEqualTypeOf<string | string[]>();
    expectTypeOf(gid.toString()).toEqualTypeOf<string>();
    expectTypeOf(GlobalID.parse("gid://bcx/Person/1")).toEqualTypeOf<GlobalID | null>();
  });

  it("rejects a model with no id", () => {
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'id' for a String
    GlobalID.create("Person");
  });
});

describe("Locator", () => {
  it("finds one, or an array", () => {
    expectTypeOf(GlobalID.Locator.locateMany(["gid://bcx/Person/1"])).toEqualTypeOf<
      Promise<unknown[]>
    >();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'collect' for a String
    GlobalID.Locator.locateMany("gid://bcx/Person/1");
  });
});

describe("SignedGlobalID", () => {
  it("is created for a purpose", () => {
    const sgid = SignedGlobalID.create(new Person(), { for: "login" });
    expectTypeOf(sgid).toEqualTypeOf<SignedGlobalID>();
    expectTypeOf(sgid.purpose).toEqualTypeOf<string | null>();
    expectTypeOf(
      SignedGlobalID.parse(sgid.toString(), { for: "login" }),
    ).toEqualTypeOf<SignedGlobalID | null>();
  });
});
