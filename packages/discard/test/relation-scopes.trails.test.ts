import { describe, expectTypeOf, it } from "vitest";
import type { Base, Relation } from "@blazetrails/activerecord";
import "../lib/discard.js";
import { DiscardRecord } from "./support/discard-record.js";
import type { Discard } from "../lib/discard.js";
import "../../activerecord/test/support/use-fixtures.js";
import type { Account } from "../../activerecord/test/models/account.js";

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    scopeOfThisFile(): T;
  }
}

type Discardable = DiscardRecord & InstanceType<typeof Discard.Model>;

describe("RelationScopes", () => {
  it("merges the augmentations of discard, of activerecord's test models and of this file", () => {
    expectTypeOf<Relation<Discardable>["discardAll"]>().toEqualTypeOf<
      () => Promise<Discardable[]>
    >();
    expectTypeOf<ReturnType<Relation<Account>["open"]>>().toEqualTypeOf<Relation<Account>>();
    expectTypeOf<Relation<Base>["open"]>().toBeNever();
    expectTypeOf<ReturnType<Relation<Base>["scopeOfThisFile"]>>().toEqualTypeOf<Base>();
  });
});
