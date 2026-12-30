import { describe, expectTypeOf, it } from "vitest";
import type { Relation } from "@blazetrails/activerecord";
import { Member as AccountsMember } from "./accounts/member.js";
import { Keeper } from "./keeper.js";
import { Member } from "./member.js";
import { Keeper as ZooKeeper } from "./zoo/keeper.js";

describe("two models of one class name in different modules", () => {
  it("each answer their own class method through a relation, whichever loads first", () => {
    expectTypeOf(AccountsMember.all().search("a")).toEqualTypeOf<Relation<AccountsMember>>();
    expectTypeOf(Member.all().search("a")).toEqualTypeOf<Relation<Member>>();
    expectTypeOf(ZooKeeper.all().search("a")).toEqualTypeOf<Relation<ZooKeeper>>();
    expectTypeOf(Keeper.all().search("a")).toEqualTypeOf<Relation<Keeper>>();
  });

  it("each answer their own scope through a relation", () => {
    expectTypeOf(AccountsMember.all().named("a")).toEqualTypeOf<Relation<AccountsMember>>();
    expectTypeOf(Member.all().named("a")).toEqualTypeOf<Relation<Member>>();
    expectTypeOf(ZooKeeper.all().named("a")).toEqualTypeOf<Relation<ZooKeeper>>();
    expectTypeOf(Keeper.all().named("a")).toEqualTypeOf<Relation<Keeper>>();
  });
});
