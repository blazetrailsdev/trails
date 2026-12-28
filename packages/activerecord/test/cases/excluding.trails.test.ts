import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect } from "vitest";
import "../../lib/index.js";
import type * as Arel from "@blazetrails/arel";
import { Nodes } from "@blazetrails/arel";
import { fixtures } from "../support/use-fixtures.js";
import { Relation } from "../../lib/relation.js";
import { DeferredIdsNotIn } from "../../lib/relation/predicate-builder/deferred-distinct-pk-in.js";
import { Post } from "../models/post.js";

constSet(TopLevel, "Post", Post);

describe("excluding deferred arm (trails)", () => {
  fixtures(["posts"]);

  it("reads the primary key off the predicate builder's table for an unloaded relation", () => {
    const aliased = new Relation(Post, { table: Post.arelTable.alias("p") });
    const relation = aliased.excluding(Post.where({ title: "Welcome to the weblog" }));

    const predicate = relation.whereClause.predicates.at(-1) as Nodes.NotIn;
    const attribute = predicate.left as Arel.Attribute;
    expect(attribute.relation).toBeInstanceOf(Nodes.TableAlias);
    expect((attribute.relation as Nodes.TableAlias).name).toBe("p");
  });

  it("nested as a subquery, excludes the ids of every argument", async () => {
    const [first, second, third] = await Post.order("id").limit(3);
    const q1 = Post.where({ id: first.id });
    const q2 = Post.where({ id: second.id });
    const all = (await Post.order("id")).map((post) => post.id);
    const nested = async (excluded: unknown) =>
      (await Post.where({ id: excluded }).order("id")).map((post) => post.id);

    expect(await nested(Post.excluding(q1, q2))).toEqual(
      all.filter((id) => id !== first.id && id !== second.id),
    );
    expect(await nested(Post.excluding(q1, third))).toEqual(
      all.filter((id) => id !== first.id && id !== third.id),
    );
    expect(await nested(Post.excluding(q1, q2, third))).toEqual(all.slice(3));
    expect(await Post.excluding(q1, q2, third).order("id").ids()).toEqual(all.slice(3));
  });

  it("materializes a loaded relation argument to literal ids", async () => {
    const loaded = await Post.where({ title: "Welcome to the weblog" }).load();
    const sql = Post.excluding(loaded).toSql();

    const predicate = Post.excluding(loaded).whereClause.predicates.at(-1);
    expect(predicate).not.toBeInstanceOf(DeferredIdsNotIn);
    expect(sql).not.toMatch(/IN \(SELECT/i);
    expect(sql).toContain(String((await loaded.records())[0].id));
  });

  it("spawns and appends the inverted predicate with no arguments", () => {
    const all = Post.all();
    const excluded = all.excluding();

    expect(excluded).not.toBe(all);
    expect(excluded.whereClause.predicates.length).toBe(all.whereClause.predicates.length + 1);
    expect(excluded.toSql()).not.toBe(all.toSql());
  });
});

describe("excluding a loaded relation of a model without a primary key (trails)", () => {
  fixtures(["edges", "vertices"]);

  it("contributes an empty id per record, matching Array(nil)", async () => {
    const { Edge } = await import("../models/edge.js");
    const loaded = await Edge.all().load();

    expect(() => Edge.excluding(loaded).toSql()).toThrow("can't quote Array");
  });
});

describe("excluding a model with a composite primary key (trails)", () => {
  fixtures(["cpkBooks", "cpkAuthors", "cpkOrders"]);

  it("builds the predicate over the composite key rather than raising", async () => {
    const { CpkBook } = await import("../models/cpk.js");
    const book = (await CpkBook.all())[0];

    const relation = CpkBook.excluding(book);
    const ids = (await relation).map((record) => record.id);
    expect(ids).toHaveLength((await CpkBook.count()) - 1);
    expect(ids).not.toContainEqual(book.id);
  });

  it("nested as a subquery, excludes the ids of every argument", async () => {
    const { CpkBook } = await import("../models/cpk.js");
    const [first, second, third, ...rest] = await CpkBook.order("id");
    const by = (book: typeof first) =>
      CpkBook.where(new Map([[["author_id", "id"], [book.id as unknown[]]]]));
    const nested = async (excluded: ReturnType<typeof CpkBook.excluding>) =>
      (await CpkBook.where({ id: excluded.select("id") }).order("id")).map((book) => book.id);
    const without = (...books: (typeof first)[]) =>
      [first, second, third, ...rest].filter((b) => !books.includes(b)).map((b) => b.id);

    expect(await nested(CpkBook.excluding(by(first), by(second)))).toEqual(without(first, second));
    expect(await nested(CpkBook.excluding(by(first), third))).toEqual(without(first, third));
  });

  it("selects only the key columns of a relation that has its own select", async () => {
    const { CpkBook } = await import("../models/cpk.js");
    const query = CpkBook.all().select("title").where({ title: "The first book" });

    const nested = CpkBook.where({ title: CpkBook.excluding(query).select("title") });
    expect(CpkBook.excluding(query).toSql()).not.toMatch(/SELECT [^(]*title[^(]*FROM[^(]*\)$/i);
    expect((await nested).map((record) => record.title)).not.toContain("The first book");
  });

  it("keeps the join of an eager-loading relation in the subquery", async () => {
    const { CpkBook } = await import("../models/cpk.js");
    const query = CpkBook.eagerLoad("author").where({ cpk_authors: { name: "x" } });

    expect(CpkBook.excluding(query).toSql()).toMatch(/IN \(SELECT .*JOIN .cpk_authors. .*WHERE/);
  });
});

describe("excluding a relation with its own select (trails)", () => {
  fixtures(["posts"]);

  it("selects the primary key in the subquery", () => {
    const sql = Post.excluding(Post.select("title").where({ title: "x" })).toSql();
    expect(sql).toMatch(/IN \(SELECT \S+\.["`]id["`] FROM/);
  });
});
