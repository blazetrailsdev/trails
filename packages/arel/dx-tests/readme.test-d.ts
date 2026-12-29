import { Attribute, sql, star, Table, type SelectManager } from "@blazetrails/arel";
import { describe, expectTypeOf, it } from "vitest";

describe("Table", () => {
  const users = new Table("users");

  it("builds a query", () => {
    expectTypeOf(users.get("name")).toEqualTypeOf<Attribute>();
    const query = users.where(users.get("name").eq("amy")).project(star());
    expectTypeOf(query).toEqualTypeOf<SelectManager>();
    expectTypeOf(query.toSql()).toEqualTypeOf<string>();
    expectTypeOf(query.take(5).skip(4)).toEqualTypeOf<SelectManager>();
  });

  it("takes raw SQL as a literal", () => {
    expectTypeOf(users.project(sql("COUNT(*)"))).toEqualTypeOf<SelectManager>();
    // @ts-expect-error Ruby raises Arel::Visitors::UnsupportedVisitError: Unsupported argument type: Hash
    users.where({ name: "amy" });
  });
});
