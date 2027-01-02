import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect, beforeAll } from "vitest";
import { fixtures } from "../support/use-fixtures.js";
import { Post } from "../models/post.js";
import { Topic } from "../models/topic.js";
import { Comment } from "../models/comment.js";
import { assertQueriesCount } from "../../lib/testing/query-assertions.js";
import { Bird } from "../models/bird.js";

describe("RelationTest", () => {
  fixtures(["posts"]);

  beforeAll(() => {
    constSet(TopLevel, "Post", Post);
    constSet(TopLevel, "Comment", Comment);
  });

  it("eager from() subquery projects the table star, not column aliases", () => {
    const relation = Comment.includes(":post").where({ "posts.type": "Post" }).order(":id");
    const sql = Comment.select("*").from(relation).toSql();
    const unquoted = sql.replace(/["`]/g, "");
    expect(unquoted).toContain("comments.* FROM comments LEFT OUTER JOIN posts");
    expect(unquoted).not.toMatch(/t0_r0/);
  });

  it("order and reorder flatten and compact blank nested arguments", () => {
    expect(() => Topic.order([null] as never)).not.toThrow();
    expect(() => Topic.reorder([{}] as never)).not.toThrow();
    expect(
      Topic.order("title")
        .order([null] as never)
        .toSql(),
    ).toContain("ORDER BY");
    expect(
      Topic.order("title")
        .reorder([{}] as never)
        .toSql(),
    ).not.toContain("ORDER BY");
  });

  it("blank join arguments are not retained in relation state", () => {
    expect(Topic.joins({}).joinsValues).toEqual([]);
    expect(Topic.leftJoins({}).leftOuterJoinsValues).toEqual([]);
    expect(Topic.leftJoins([]).leftOuterJoinsValues).toEqual([]);
  });

  it("except with unrecognized key is a no-op", async () => {
    const relation = Post.where({ author_id: 1 }).order("id ASC").limit(1);
    const baseline = (await relation).map((p) => p.id);

    const unchanged = relation.except("bogus");
    expect((await unchanged).map((p) => p.id)).toEqual(baseline);
  });

  it("only does not replay unscope on merge", () => {
    const stripped = Post.where({ author_id: 1 }).order("id ASC").limit(1).only("where");

    const merged = Post.order("title").limit(5).merge(stripped);
    expect(merged.toSql()).toContain("ORDER BY");
    expect(merged.toSql()).toContain("LIMIT");

    expect(Post.all().distinct().only("distinct").toSql()).toContain("DISTINCT");
    expect(Post.all().distinct().only("where").toSql()).not.toContain("DISTINCT");
  });

  it("first or initialize without attributes keeps its capture across a nested build", async () => {
    await Bird.createBang({ color: "yellow", name: "canary" });
    let nested: Bird | undefined;
    const parrot = await Bird.where({ color: "green" }).firstOrInitialize(undefined, (bird) => {
      nested = new Bird({ name: "nested" });
      bird.enableCount = true;
    });
    expect(parrot.totalCount).toBe(1);
    expect(nested!.totalCount).toBeUndefined();
    expect(nested!.name).toBe("nested");
  });
});

describe.each([
  ["Symbol", (name: string): unknown => Symbol.for(name)],
  ["String", (name: string): unknown => name],
])("a Hash argument with %s keys", (_type, key) => {
  fixtures(["posts", "comments", "authors", "topics"]);

  const hash = (entries: Record<string, unknown>) => {
    const hash = new Hash<unknown, unknown>();
    for (const [name, value] of Object.entries(entries)) hash.set(key(name), value);
    return hash as never;
  };

  it("isExists finds by its entries, and by none when it is empty", async () => {
    expect(await Post.isExists(hash({ id: 1 }))).toBe(true);
    expect(await Post.isExists(hash({ id: 0 }))).toBe(false);
    expect(await Post.isExists(hash({}))).toBe(true);
  });

  it("updateAll and updateColumns write its entries", async () => {
    expect(await Topic.where({ id: 1 }).updateAll(hash({ title: "written" }))).toBe(1);
    expect((await Topic.find(1)).title).toBe("written");
    await (await Topic.find(1)).updateColumns(hash({ title: "again" }));
    expect((await Topic.find(1)).title).toBe("again");
  });

  it("where takes one as a nested table condition", () => {
    const sql = (conditions: Record<string, unknown>) =>
      Post.joins(":comments").where(conditions).toSql();
    const expected = sql({ comments: { id: 1 } });
    expect(sql({ comments: hash({ id: 1 }) })).toBe(expected);
    expect(sql(hash({ comments: hash({ id: 1 }) }))).toBe(expected);
  });

  it("where and sanitizeSql take one as named binds", () => {
    for (const [sql, binds] of [
      ["title = :t AND body <> '?'", { t: "x" }],
      ["id = :a", { a: Post.arelTable.get("id") }],
      ["id = :a", {}],
    ] as const) {
      expect(Post.where(sql, hash(binds)).toSql()).toBe(Post.where(sql, binds).toSql());
    }
    expect(Post.sanitizeSql(["title = :t", hash({ t: "x" })])).toBe("title = 'x'");
  });
});

describe("== on a loaded relation", () => {
  fixtures(["posts", "comments", "authors"]);

  it("rbEqual answers for a loaded relation, association and proxy", async () => {
    const posts = Post.where({ id: [1, 2] }).order("id");
    await posts.load();
    const [first, second] = [await Post.find(1), await Post.find(2)];
    expect(rbEqual([posts], [[first, second]])).toBe(true);
    expect(rbEqual([posts], [[second, first]])).toBe(false);
    const comments = first.comments.order("id");
    await Promise.all([comments.load(), first.comments.load()]);
    const expected = await Comment.where({ post_id: 1 }).order("id");
    expect(expected.length).toBeGreaterThan(1);
    expect(rbEqual([comments], [[...expected]])).toBe(true);
    expect(rbEqual([first.comments], [[...first.comments.target]])).toBe(true);
  });

  it("equals answers a promise for an unloaded relation", async () => {
    const answer = Post.where({ id: 1 }).equals([await Post.find(1)]);
    expect(answer).toBeInstanceOf(Promise);
    expect(await answer).toBe(true);
  });

  it("or compares loaded association relations as CTEs, and runs no query for an unloaded one", async () => {
    const post = await Post.find(1);
    const withComments = (comments: unknown) => Post.with({ c: comments as never });
    const [ascending, same, descending, unloaded] = ["id", "id ASC", "id DESC", "id"].map((order) =>
      post.comments.order(order),
    );
    for (const comments of [ascending, same, descending]) await comments.load();
    expect(() => withComments(ascending).or(withComments(same))).not.toThrow();
    expect(() => withComments(ascending).or(withComments(descending))).toThrow(
      /structurally compatible/,
    );
    await assertQueriesCount(0, {}, async () => {
      const [loaded, cold] = [withComments(ascending), withComments(unloaded)];
      expect(() => loaded.or(cold)).toThrow(/structurally compatible/);
      expect(() => cold.or(loaded)).toThrow(/structurally compatible/);
    });
  });
});
