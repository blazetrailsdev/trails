import { describe, expect, it } from "vitest";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { rbModName } from "@blazetrails/ruby-compat/object";
import type { CollectionProxy } from "../../../lib/associations/collection-proxy.js";
import type { Base } from "../../../lib/base.js";
import type { Relation } from "../../../lib/relation.js";
import { fixtures } from "../../support/use-fixtures.js";
import { Post } from "../../models/post.js";
import { Reply } from "../../models/reply.js";
import { Topic } from "../../models/topic.js";

describe("Relation round-trips Marshal", () => {
  fixtures(["topics", "posts", "comments"]);

  async function ids(relation: { toArray(): Promise<Base[]> }): Promise<unknown[]> {
    return (await relation.toArray()).map((record) => record.id);
  }

  function roundTrip<T>(value: T): T {
    return Marshal.load(Marshal.dump(value)) as T;
  }

  it("loads the same records from a model's relation", async () => {
    const relation = Topic.where({ approved: true }).order("id");
    const loaded = roundTrip(relation);

    expect(loaded).toBeInstanceOf(relation.constructor);
    expect(await ids(loaded)).toEqual(await ids(relation));
    expect((await ids(loaded)).length).toBeGreaterThan(0);
    expect(await ids(roundTrip(Topic.all()))).toEqual(await ids(Topic.all()));
  });

  it("loads the same records from an association scope and from a CollectionProxy", async () => {
    const topic = await Topic.find(1);
    const scope = topic.association("replies").scope() as Relation<Base>;
    const proxy = topic.replies as unknown as CollectionProxy<Base>;
    const expected = await ids(scope);

    expect(expected.length).toBeGreaterThan(0);
    expect(await ids(roundTrip(scope))).toEqual(expected);
    expect(await ids(roundTrip(proxy))).toEqual(expected);
  });

  it("seats a delegate class under its model, and inspect still names its superclass", async () => {
    const relation = Reply.where({ id: 0 });

    expect(rbModName(relation.constructor)).toBe("Reply::ActiveRecord_Relation");
    expect(await relation.inspect()).toBe("#<ActiveRecord::Relation []>");
  });

  const load = () => roundTrip(Topic.where({ approved: true }));

  it("keeps its values when it is spawned from", async () => {
    const built = Topic.where({ approved: true }).order("id");
    expect(load().order("id").toSql()).toBe(built.toSql());
    expect(await load().order("id").ids()).toEqual(await built.ids());
    expect(load().unscope(":where").toSql()).toBe(Topic.all().toSql());
  });

  it("keeps the Hashes its values hold", async () => {
    expect((await roundTrip(Topic.createWith({ title: "x" })).create()).title).toBe("x");
    for (const relation of [
      Post.with({ c: Post.where({ id: 1 }) }),
      Post.where("title = :t", { t: "x" }),
      Post.joins({ comments: "post" }),
      Post.eagerLoad({ comments: "post" }),
    ]) {
      expect(roundTrip(relation).order("id").toSql()).toBe(relation.order("id").toSql());
    }
  });

  it("reads back a value set on it", () => {
    const loaded = load();
    loaded.limitValue = 3;
    expect(loaded.limitValue).toBe(3);
    expect(Object.keys(loaded.values()).sort()).toEqual(["limit", "where"]);
  });
});
