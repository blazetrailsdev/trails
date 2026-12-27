import { beforeEach, describe, expect, it } from "vitest";
import type { Relation } from "@blazetrails/activerecord";
import { Collectors, type Nodes } from "@blazetrails/arel";
import type { QueryAttribute } from "../../../lib/relation/query-attribute.js";
import { Range } from "@blazetrails/ruby-compat/range";
import { fixtures } from "../../support/use-fixtures.js";
import { Post } from "../../models/post.js";

describe("a relation built before its model's schema loads", () => {
  fixtures(["posts"]);

  beforeEach(async () => {
    await Post.connectionPool().schemaCache.clearDataSourceCacheBang("posts");
    Post.reloadSchemaFromCache();
    expect(Object.keys(Post.columnsHash())).toEqual([]);
  });

  const bindOf = (relation: Relation<Post>): QueryAttribute =>
    (relation.whereClause.predicates[0] as Nodes.Equality).right as unknown as QueryAttribute;

  const binds = async (relation: Relation<Post>): Promise<unknown[]> => {
    const { visitor } = await Post.leaseConnection();
    const values = visitor.compile(relation.arel().ast, new Collectors.Bind()) as QueryAttribute[];
    return values.map((bind) => bind.valueForDatabase);
  };

  it.each([
    ["one value", () => Post.where({ author_id: "1" })],
    ["an array of one value", () => Post.where({ author_id: ["1"] })],
    ["a negated value", () => Post.where().not({ author_id: "1" })],
    ["a range", () => Post.where({ author_id: new Range("1", "2") })],
  ])("casts %s as a loaded one does", async (_name, build) => {
    const cold = build();
    await Post.loadSchema();
    expect(await binds(cold)).toEqual(await binds(build()));
    expect((await binds(cold))[0]).toBe(1);
  });

  it.each([
    ["inclusive", false],
    ["exclusive", true],
  ])("finds the rows of an %s range whose end is out of range", async (_name, excludeEnd) => {
    const build = () =>
      Post.where({ id: new Range<number | bigint>(1, 2n ** 70n, excludeEnd) }).order("id");
    const cold = await build().ids();
    expect(cold).toEqual(await build().ids());
    expect(cold).not.toEqual([]);
  });

  it.each([
    ["value", () => Post.where({ author_id: 1 })],
    ["range", () => Post.where({ author_id: new Range(1, 2) })],
  ])("equals a relation built with the same %s after the load", async (_name, build) => {
    const cold = build();
    await Post.loadSchema();
    const warm = build();
    expect(cold.whereClause.equals(warm.whereClause)).toBe(true);
    expect(warm.whereClause.equals(cold.whereClause)).toBe(true);
    expect(cold.whereClause.hash()).toBe(warm.whereClause.hash());
    expect(cold.or(warm).toSql()).toBe(warm.toSql());
  });

  it("memoizes a value before the load, and again after it", async () => {
    const cold = bindOf(Post.where({ author_id: "1" }));
    expect(cold.value()).toBe("1");
    expect(cold.valueForDatabase).toBe("1");
    await Post.loadSchema();
    expect(cold.valueForDatabase).toBe(1);
    expect(Object.hasOwn(cold, "__valueForDatabase")).toBe(true);
  });

  it("memoizes the value of a name that is not a column on a loaded model", async () => {
    await Post.loadSchema();
    const bind = Post.predicateBuilder.buildBindAttribute("not_a_column", "x");
    void bind.valueForDatabase;
    expect(Object.hasOwn(bind, "__valueForDatabase")).toBe(true);
  });

  it("finds no row for a value out of the column's range", async () => {
    const cold = Post.where({ author_id: 2n ** 70n });
    expect(await cold).toEqual([]);
  });

  it.each([
    ["ids", (relation: Relation<Post>) => relation.ids()],
    ["pluck", (relation: Relation<Post>) => relation.pluck("id")],
    ["count", (relation: Relation<Post>) => relation.count()],
    ["exists", (relation: Relation<Post>) => relation.isExists()],
    ["updateAll", (relation: Relation<Post>) => relation.updateAll({ title: "cold" })],
    ["deleteAll", (relation: Relation<Post>) => relation.deleteAll()],
  ])("loads the schema before %s runs its query", async (_name, run) => {
    const cold = Post.where({ author_id: "1" });
    await run(cold);
    expect(bindOf(cold).valueForDatabase).toBe(1);
  });
});
