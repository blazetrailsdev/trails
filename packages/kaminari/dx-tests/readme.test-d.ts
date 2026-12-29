import { Base, type Relation } from "@blazetrails/activerecord";
import { ActionController } from "@blazetrails/actionpack";
import { Kaminari, type PaginatableArray } from "@blazetrails/kaminari";
import { describe, expectTypeOf, it } from "vitest";

class User extends Base {
  declare name: string;
  static {
    this.paginatesPer(50);
    this.maxPaginatesPer(100);
  }
}
const params = new ActionController.Parameters({ page: "3", per: "10" });

describe("a model's page scope", () => {
  it("stays a relation of the model through per, padding and withoutCount", () => {
    expectTypeOf(User.page(params.get("page"))).toEqualTypeOf<Relation<User>>();
    expectTypeOf(User.page(7).per(params.get("per")).padding(3)).toEqualTypeOf<Relation<User>>();
    expectTypeOf(User.order("name").page(7).withoutCount()).toEqualTypeOf<Relation<User>>();
  });

  it("answers what needs a count as a promise, and the rest at once", () => {
    const users = User.page(1);
    expectTypeOf(users.totalCount()).toEqualTypeOf<Promise<number>>();
    expectTypeOf(users.totalPages()).toEqualTypeOf<Promise<number>>();
    expectTypeOf(users.nextPage()).toEqualTypeOf<Promise<number | null>>();
    expectTypeOf(users.isLastPage()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(users.currentPage()).toEqualTypeOf<number>();
    expectTypeOf(users.isFirstPage()).toEqualTypeOf<boolean>();
  });

  it("requires a number of rows", () => {
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1)
    User.page(1).per();
  });
});

describe("Kaminari", () => {
  it("paginates an array and keeps its elements' type", () => {
    const names = Kaminari.paginateArray(["a", "b"], { totalCount: 145 }).page(1).per(10);
    expectTypeOf(names).toEqualTypeOf<PaginatableArray<string>>();
    expectTypeOf(names[0]).toEqualTypeOf<string>();
  });

  it("yields a typed config", () => {
    Kaminari.configure((config) => {
      expectTypeOf(config.defaultPerPage).toEqualTypeOf<number>();
      config.maxPerPage = null;
      // @ts-expect-error Ruby raises NoMethodError: undefined method `per_page='
      config.perPage = 25;
    });
  });
});
