import { beforeEach, describe, expect, it, vi } from "vitest";
import { ValueType } from "@blazetrails/activemodel";
import { Base } from "../../../lib/index.js";
import { Comment } from "../../models/comment.js";
import type { Relation } from "@blazetrails/activerecord";
import { Collectors, type Nodes } from "@blazetrails/arel";
import type { QueryAttribute } from "../../../lib/relation/query-attribute.js";
import { Range } from "@blazetrails/ruby-compat/range";
import { fixtures } from "../../support/use-fixtures.js";
import { Post } from "../../models/post.js";
import { Book } from "../../models/book.js";
import { Author } from "../../models/author.js";
import { modelsAwaitingSchema } from "../../../lib/relation/predicate-builder/deferred-distinct-pk-in.js";

describe("a relation built before its model's schema loads", () => {
  fixtures(["posts", "comments", "books", "authors"]);

  beforeEach(async () => {
    await Post.connectionPool().schemaCache.clearDataSourceCacheBang("posts");
    Post.reloadSchemaFromCache();
    expect(Object.keys(Post.columnsHash())).toEqual([]);
  });

  const cool = async () => {
    for (const klass of [Post, Comment, Book, Author]) {
      await klass.connectionPool().schemaCache.clearDataSourceCacheBang(klass.tableName!);
      klass.reloadSchemaFromCache();
    }
  };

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

  it("qualifies the order and select columns as a loaded one does", async () => {
    const build = () =>
      Post.where({ author_id: "1" }).order({ id: "asc" }).order(":title").select("body", "id");
    const cold = build();
    const colds = await cold;
    const warm = build();
    expect(warm.toSql()).toMatch(/ORDER BY ["`]posts["`]\.["`]id["`] ASC/);
    expect(cold.toSql()).toBe(warm.toSql());
    expect(colds.map((post) => post.id)).toEqual((await warm).map((post) => post.id));
  });

  it("loads the schema of another cold model in a subquery and an association condition", async () => {
    const builds = [
      () => Post.where({ id: Comment.where({ post_id: "1" }).select("post_id") }),
      () =>
        Post.joins(":comments")
          .where({ comments: { post_id: "1" } })
          .order("id"),
    ];
    for (const build of builds) {
      await cool();
      const cold = build();
      await cold;
      expect((await binds(cold))[0]).toBe(1);
      expect(Object.keys(Comment.columnsHash())).not.toEqual([]);
      expect(cold.toSql()).toBe(build().toSql());
    }
  });

  it.each([
    ["a column", () => Book.inOrderOf("status", ["published", "proposed"])],
    ["nil", () => Book.inOrderOf("nullable_status", [null, "married"])],
    ["a value it cannot cast", () => Book.inOrderOf("status", ["published", "bogus"])],
  ])("inOrderOf compiles what a loaded one does given %s", async (_name, build) => {
    await cool();
    const cold = build();
    const ids = await cold.ids();
    expect(ids).not.toEqual([]);
    expect(ids).toEqual(await build().ids());
    expect(cold.toSql()).toBe(build().toSql());
  });

  const inOrder = () => Book.inOrderOf("status", ["published", "proposed"]);
  const unfiltered = () => Book.inOrderOf("status", ["published", "proposed"], false).order("id");
  it.each([
    ["reverseOrder", () => inOrder().reverseOrder()],
    ["reverseOrder twice", () => inOrder().reverseOrder().reverseOrder()],
    ["invertWhere", () => inOrder().invertWhere()],
    ["invertWhere twice", () => inOrder().invertWhere().invertWhere()],
    [
      "invertWhere after another where",
      () => Book.where({ id: "1" }).merge(inOrder()).invertWhere(),
    ],
    ["invertWhere with nil", () => Book.inOrderOf("status", [null, "published"]).invertWhere()],
    ["rewhere", () => inOrder().rewhere({ status: "proposed" })],
    ["rewhere of nil", () => Book.inOrderOf("status", [null, "published"]).rewhere({ status: 0 })],
    ["merge", () => inOrder().merge(Book.where({ status: "proposed" }))],
    ["merge into a where", () => Book.where({ status: "written" }).merge(inOrder())],
    ["merge of two", () => inOrder().merge(Book.inOrderOf("status", ["written"]))],
    ["unscope", () => inOrder().unscope({ ":where": "status" })],
    [
      "or",
      () =>
        inOrder()
          .unscope(":order")
          .or(Book.where({ id: "1" })),
    ],
  ])("inOrderOf then %s compiles what a loaded one does", async (_name, build) => {
    await cool();
    const cold = build();
    const ids = await cold.ids();
    expect(ids).toEqual(await build().ids());
    expect(cold.toSql()).toBe(build().toSql());
  });

  it("inOrderOf then last finds the records a loaded one does", async () => {
    const lasts = async () => [
      (await inOrder().last())?.id,
      ((await inOrder().last(2)) as Book[]).map((book) => book.id),
      (await unfiltered().last())?.id,
    ];
    await cool();
    const first = (await inOrder().last())?.id;
    await cool();
    const pair = ((await inOrder().last(2)) as Book[]).map((book) => book.id);
    await cool();
    const loose = (await unfiltered().last())?.id;
    expect([first, pair, loose]).toEqual(await lasts());
  });

  it("inOrderOf with filter: false finds the rows a loaded one does once changed", async () => {
    const builds = [
      () => Book.where({ status: "written" }).merge(unfiltered()).invertWhere(),
      () => unfiltered().rewhere({ status: "written" }),
      () => unfiltered().reverseOrder(),
    ];
    for (const build of builds) {
      await cool();
      const ids = await build().ids();
      expect(ids).toEqual(await build().ids());
    }
  });

  const bogus = (filter = true) => Book.inOrderOf("nullable_status", ["bogus"], filter);
  const none: [string, () => Relation<Book>][] = [
    ["rewhere", () => bogus().rewhere({ nullable_status: "married" })],
    ["unscope of the column", () => bogus().unscope({ ":where": "nullable_status" })],
    ["unscope of every condition", () => bogus().unscope(":where")],
    ["invertWhere", () => bogus().invertWhere()],
    ["reorder", () => bogus().rewhere({ nullable_status: "married" }).reorder("id")],
    ["filter: false, then reorder", () => bogus(false).reorder("id")],
    ["filter: false, then invertWhere", () => bogus(false).where({ id: "1" }).invertWhere()],
    ["merge", () => bogus().merge(Book.where({ nullable_status: "married" }))],
    ["merge into another", () => Book.all().merge(bogus(false).reorder("id"))],
    ["and", () => Book.all().and(bogus(false).unscope(":order"))],
    [
      "a subquery",
      () => Book.where({ id: bogus().rewhere({ nullable_status: "married" }).select("id") }),
    ],
  ];
  it.each(none)("inOrderOf stays none after %s when no value casts", async (_name, build) => {
    await cool();
    expect(await build().ids()).toEqual([]);
    await cool();
    expect(await build().count()).toBe(0);
    await cool();
    expect(await build().isExists()).toBe(false);
    await cool();
    const toSqlFirst = build();
    toSqlFirst.toSql();
    expect(await toSqlFirst).toEqual([]);
    expect(await build()).toEqual([]);
  });

  it("inOrderOf writes no row when no value casts", async () => {
    const build = () => bogus().invertWhere().unscope(":order");
    await cool();
    expect(await build().updateAll({ name: "changed" })).toBe(0);
    await cool();
    expect(await build().deleteAll()).toBe(0);
  });

  it("or of an inOrderOf no value of which casts finds the other's rows", async () => {
    const other = () => Book.where({ id: "1" });
    const builds = [
      () => bogus(false).unscope(":order").or(other()),
      () => bogus().rewhere({ id: "2" }).unscope(":order").or(other()),
      () => other().or(bogus().rewhere({ id: "2" }).unscope(":order")),
      () => unfiltered().unscope(":order").or(other()).order("id"),
    ];
    for (const build of builds) {
      await cool();
      const ids = await build().ids();
      expect(ids).toEqual(await build().ids());
      expect(ids).not.toEqual([]);
    }
  });

  it("or compares an inOrderOf built cold with another relation once its schema loads", async () => {
    const other = () => Book.where({ id: "1" }).order("id");
    const none = () => Book.inOrderOf("nullable_status", ["bogus"]);
    const some = () => Book.inOrderOf("nullable_status", ["married"]);
    for (const build of [() => none().or(other()), () => other().or(none())]) {
      await cool();
      expect(await build().ids()).toEqual([1]);
      expect(await build().ids()).toEqual([1]);
    }
    for (const build of [() => some().or(other()), () => other().or(some())]) {
      await cool();
      await expect(build().ids()).rejects.toThrow(/must be structurally compatible/);
      expect(build).toThrow(/must be structurally compatible/);
    }
    await cool();
    const [married, bogus] = [some(), none()];
    await Book.loadSchema();
    expect(() => married.or(other())).toThrow(/must be structurally compatible/);
    expect(() => other().or(married)).toThrow(/must be structurally compatible/);
    expect(await bogus.or(other()).ids()).toEqual([1]);
  });

  it("inOrderOf casts by the type of another cold model's column", async () => {
    await cool();
    await Book.loadSchema();
    const build = () => Book.joins(":author").inOrderOf("authors.id", ["2", "1"]).order("books.id");
    const cold = build();
    expect(await cold.ids()).toEqual(await build().ids());
    expect(cold.toSql()).toBe(build().toSql());
  });

  it.each([
    ["filter: false", () => Book.inOrderOf("status", ["published"], false).order("id")],
    ["only values it cannot cast", () => Book.inOrderOf("nullable_status", ["bogus"])],
    [
      "only values it cannot cast and filter: false",
      () => Book.inOrderOf("nullable_status", ["bogus"], false),
    ],
  ])("inOrderOf finds the rows a loaded one does given %s", async (_name, build) => {
    await cool();
    const ids = await build().ids();
    expect(ids).toEqual(await build().ids());
  });

  it("runs a relation built from one whose dotted order column was cold", async () => {
    const cold = Post.joins(":comments").order("comments.id");
    const limited = cold.limit(1);
    await cold;
    expect((await limited).length).toBe(1);
  });

  it("stops awaiting a model once its load has run, though its table is missing", async () => {
    class Missing extends Base {
      static {
        this.tableName = "a_missing_table";
      }
    }
    const cold = Post.where({ id: Missing.where({ post_id: "1" }).select("post_id") });
    expect(modelsAwaitingSchema(cold)).toEqual([Missing]);
    await expect(cold.toArray()).rejects.toThrow();
    expect(modelsAwaitingSchema(cold)).toEqual([]);
  });

  it("asks a loaded type whether it forces equality", async () => {
    class ForcedType extends ValueType {
      override isForceEquality(value: unknown): boolean {
        return Array.isArray(value);
      }
      override serialize(value: unknown): unknown {
        return JSON.stringify(value);
      }
    }
    class ForcedPost extends Base {
      static {
        this.tableName = "posts";
        this.attribute("body", new ForcedType());
      }
    }
    ForcedPost.reloadSchemaFromCache();
    const type = vi.spyOn(ForcedPost.predicateBuilder.table, "type");
    type.mockReturnValue(new ValueType());
    const cold = ForcedPost.where({ body: ["a", "b"] });
    type.mockRestore();
    await ForcedPost.loadSchema();
    expect(cold.toSql()).toBe(ForcedPost.where({ body: ["a", "b"] }).toSql());
    expect(cold.toSql()).toMatch(/= '\[/);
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
