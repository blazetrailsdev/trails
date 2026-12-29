import { Base, NotSupportedError, OrmAdapter } from "@blazetrails/orm-adapter";
import { describe, expectTypeOf, it } from "vitest";

describe("OrmAdapter", () => {
  it("lists the adapters", () => {
    expectTypeOf(OrmAdapter.adapters()).toEqualTypeOf<(typeof Base)[]>();
  });

  it("takes conditions as a hash", () => {
    class Users extends Base {}
    const adapter = new Users(Object);
    adapter.findFirst({ name: "fred" });
    adapter.findAll({ conditions: { name: "fred" }, limit: 10 });
    expectTypeOf(new NotSupportedError().toString()).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'delete' for a String
    adapter.findFirst("fred");
  });
});
