import { describe, it, expect } from "vitest";
import { Nodes } from "@blazetrails/arel";
import "../../../lib/index.js";
import { fixtures } from "../../support/use-fixtures.js";
import { Post } from "../../models/post.js";
import type { Relation } from "../../../lib/relation.js";
import { EXCEPT_ONLY_KEYS } from "../../../lib/relation/query-methods.js";
import { WhereClause } from "../../../lib/relation/where-clause.js";

fixtures([]);
type JoinInternals = {
  joinsValues: unknown[];
  groupValues: string[];
  orderValues: unknown[];
};

function relation(): Relation<Post> {
  return Post.all();
}

function internals(rel: Relation<Post, boolean>): JoinInternals {
  return rel as unknown as JoinInternals;
}

describe("Relation value accessor Rails semantics", () => {
  it("joins_values= split-routes association hashes and raw joins", () => {
    const rel = relation();
    rel.joinsValues = [{ category: {} }, "LEFT JOIN comments ON comments.post_id = posts.id"];
    expect(internals(rel).joinsValues).toEqual([
      { category: {} },
      "LEFT JOIN comments ON comments.post_id = posts.id",
    ]);
  });

  it("joins_values= round-trips in insertion order (no named-before-raw reorder)", () => {
    const rel = relation();
    rel.joinsValues = ["RAW JOIN x", { category: {} }];
    expect(rel.joinsValues).toEqual(["RAW JOIN x", { category: {} }]);
  });

  it("joins_values= overwrites prior join state", () => {
    const rel = relation();
    rel.joinsValues = [{ category: {} }];
    rel.joinsValues = ["RAW JOIN x"];
    expect(internals(rel).joinsValues).toEqual(["RAW JOIN x"]);
  });

  it("readonly_value defaults to nil (null) when unset", () => {
    expect(relation().readonlyValue).toBeNull();
  });

  it("reordering_value defaults to nil (null) when unset", () => {
    expect(relation().reorderingValue).toBeNull();
  });

  it("skip_query_cache_value defaults to nil (null) when unset", () => {
    expect(relation().skipQueryCacheValue).toBeNull();
  });

  it("readonly_value reflects an explicit false distinct from unset", () => {
    const rel = relation();
    rel.readonlyValue = false;
    expect(rel.readonlyValue).toBe(false);
    expect(rel.isReadonly).toBe(false);
    expect(relation().isReadonly).toBeNull();
  });

  it("unscope(:readonly) clears readonly_value back to nil (null)", () => {
    const rel = relation().readonly();
    expect(rel.readonlyValue).toBe(true);
    expect(rel.unscope(":readonly").readonlyValue).toBeNull();
  });

  it("except(:strict_loading) clears strict_loading_value back to nil (null)", () => {
    const rel = relation().strictLoading();
    expect(rel.strictLoadingValue).toBe(true);
    expect(rel.except("strictLoading").strictLoadingValue).toBeNull();
  });

  it("group_values returns the stored reference", () => {
    const rel = relation().group("title");
    expect(rel.groupValues).toBe(internals(rel).groupValues);
  });

  it("order_values returns the stored reference", () => {
    const rel = relation().order("title");
    expect(rel.orderValues).toBe(internals(rel).orderValues);
  });

  it("order_values stores a raw SQL bind ordering as an Arel SqlLiteral node", () => {
    const rel = relation().order([new Nodes.SqlLiteral("id = ?"), 1]);
    expect(rel.orderValues).toBe(internals(rel).orderValues);
    expect(rel.orderValues[0]).toBeInstanceOf(Nodes.SqlLiteral);
    expect((rel.orderValues[0] as Nodes.SqlLiteral).toString()).toMatch(/^id = '?1'?$/);
  });

  it("select_values returns the shared frozen empty array when unset", () => {
    expect(relation().selectValues).toBe(relation().selectValues);
    expect(relation().selectValues).toEqual([]);
  });

  it("an unset clause reader hands back the shared frozen empty clause", () => {
    const rel = relation();
    expect(rel.whereClause).toBe(relation().whereClause);
    expect(rel.fromClause).toBe(relation().fromClause);
    expect(Object.isFrozen(rel.whereClause)).toBe(true);
    expect(Object.isFrozen(rel.fromClause)).toBe(true);

    rel.whereClause = rel.whereClause.plus(new WhereClause([new Nodes.SqlLiteral("1=0")]));
    expect(rel.whereClause.predicates).toHaveLength(1);
    expect(relation().whereClause.predicates).toEqual([]);
  });

  it("values() covers exactly the Relation::VALUE_METHODS key set", () => {
    expect(Object.keys(Post.all().values())).toEqual([]);
    const rel = Post.all().order("id").limit(2).distinct();
    expect(new Set(Object.keys(rel.values()))).toEqual(new Set(["order", "limit", "distinct"]));
    for (const key of Object.keys(rel.values())) {
      expect(EXCEPT_ONLY_KEYS).toContain(key);
    }
  });
});
