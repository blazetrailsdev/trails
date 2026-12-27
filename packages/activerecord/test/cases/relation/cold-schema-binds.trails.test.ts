import { beforeEach, describe, expect, it } from "vitest";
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

  const binds = async (relation: any): Promise<unknown[]> => {
    const connection = await Post.leaseConnection();
    const [, values] = connection.toSqlAndBinds(relation.arel()) as [string, any[]];
    return values.map((bind) => bind.valueForDatabase ?? bind);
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

  it("finds no row for a value out of the column's range", async () => {
    const cold = Post.where({ author_id: 2n ** 70n });
    expect(await cold.toArray()).toEqual([]);
  });

  it.each([
    ["ids", (relation: any) => relation.ids()],
    ["pluck", (relation: any) => relation.pluck("id")],
    ["count", (relation: any) => relation.count()],
    ["exists", (relation: any) => relation.isExists()],
    ["updateAll", (relation: any) => relation.updateAll({ title: "cold" })],
    ["deleteAll", (relation: any) => relation.deleteAll()],
  ])("loads the schema before %s runs its query", async (_name, run) => {
    const cold: any = Post.where({ author_id: "1" });
    await run(cold);
    expect(cold.whereClause.predicates[0].right.valueForDatabase).toBe(1);
  });
});
