import { describe, it, expectTypeOf, assertType } from "vitest";
import {
  Arel,
  type AssociationProxy,
  Base,
  type GroupKey,
  type MigrationError,
  PendingMigrationError,
  Relation,
} from "@blazetrails/activerecord";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { sql } from "@blazetrails/arel";

class Post extends Base {
  declare title: string;
  declare published: boolean;
  declare created_at: Date;

  static {
    this.attribute("title", "string");
    this.attribute("published", "boolean");
    this.attribute("created_at", "datetime");
  }
}

describe("query chaining DX", () => {
  it("a Relation<Post> is awaitable and resolves to Post[]", async () => {
    const rel = {} as Relation<Post>;
    const rows = await rel;
    expectTypeOf(rows).toEqualTypeOf<Post[]>();
  });

  it("Relation is PromiseLike (then/catch/finally)", () => {
    const rel = {} as Relation<Post>;
    assertType<Relation<Post>["then"]>(rel.then);
    assertType<Relation<Post>["catch"]>(rel.catch);
    assertType<Relation<Post>["finally"]>(rel.finally);
  });

  it("Relation finder methods preserve T through the generic", async () => {
    const rel = {} as Relation<Post>;
    expectTypeOf(await rel.first()).toEqualTypeOf<Post | null>();
    expectTypeOf(await rel.firstBang()).toEqualTypeOf<Post>();
    expectTypeOf(await rel.last()).toEqualTypeOf<Post | null>();
    expectTypeOf(await rel.sole()).toEqualTypeOf<Post>();
    expectTypeOf(await rel.take(5)).toEqualTypeOf<Post[]>();
    expectTypeOf(await rel.findBy({ published: true })).toEqualTypeOf<Post | null>();
  });

  it("findEach / findInBatches / inBatches yield typed records and relations", async () => {
    const rel = {} as Relation<Post>;
    await rel.findEach({}, (record) => {
      expectTypeOf(record).toEqualTypeOf<Post>();
    });
    for await (const record of rel.findEach()) {
      expectTypeOf(record).toEqualTypeOf<Post>();
    }
    await rel.findInBatches({}, (batch) => {
      expectTypeOf(batch).toEqualTypeOf<Post[]>();
    });
    await rel.inBatches({}, async (batch) => {
      expectTypeOf(await batch.first()).toEqualTypeOf<Post | null>();
    });
  });

  it("Relation ordinal finders (second..fortyTwo) return T | null", async () => {
    const rel = {} as Relation<Post>;
    expectTypeOf(await rel.second()).toEqualTypeOf<Post | null>();
    expectTypeOf(await rel.third()).toEqualTypeOf<Post | null>();
    expectTypeOf(await rel.fortyTwo()).toEqualTypeOf<Post | null>();
    expectTypeOf(await rel.secondToLast()).toEqualTypeOf<Post | null>();
  });

  it("find(id) vs find([ids]) — overload picks scalar vs array", async () => {
    const rel = {} as Relation<Post>;
    expectTypeOf(await rel.find(1)).toEqualTypeOf<Post>();
    expectTypeOf(await rel.find([1, 2, 3])).toEqualTypeOf<Post[]>();
  });

  it("findOrCreateByBang / createOrFindByBang return T", async () => {
    const rel = {} as Relation<Post>;
    expectTypeOf(await rel.findOrCreateByBang({ title: "x" })).toEqualTypeOf<Post>();
    expectTypeOf(await rel.createOrFindByBang({ title: "x" })).toEqualTypeOf<Post>();
  });

  it("Post.where returns Relation<Post> — chain keeps the generic", async () => {
    const rel = Post.where({ published: true });
    expectTypeOf(rel).toMatchTypeOf<Relation<Post>>();
    const rows = await rel;
    expectTypeOf(rows).toEqualTypeOf<Post[]>();
  });

  it("Post.includes returns Relation<Post> and chains", () => {
    expectTypeOf(Post.includes("author")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.includes("author").where({ published: true })).toMatchTypeOf<
      Relation<Post>
    >();
  });

  it("Post.preload / eagerLoad / references return Relation<Post>", () => {
    expectTypeOf(Post.preload("comments")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.eagerLoad("author")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.references("authors")).toMatchTypeOf<Relation<Post>>();
  });

  it("Post.having / lock / readonly / strictLoading return Relation<Post>", () => {
    expectTypeOf(Post.having("COUNT(*) > 1")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.lock()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.readonly()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.strictLoading()).toMatchTypeOf<Relation<Post>>();
  });

  it("Post.reselect / reorder / rewhere / regroup return Relation<Post>", () => {
    expectTypeOf(Post.reselect("title")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.reorder("title ASC")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.rewhere({ title: "x" })).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.regroup("title")).toMatchTypeOf<Relation<Post, true>>();
  });

  it("Post.annotate / extending / unscope / createWith return Relation<Post>", () => {
    expectTypeOf(Post.annotate("hint")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.extending()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.unscope(":where")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.createWith({ title: "x" })).toMatchTypeOf<Relation<Post>>();
  });

  it("Post.inOrderOf / excluding / or / and return Relation<Post>", () => {
    expectTypeOf(Post.inOrderOf("title", ["a", "b"])).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.excluding()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(
      Post.where({ published: true }).or(Post.where({ published: false })),
    ).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.where({ published: true }).and(Post.where({ title: "x" }))).toMatchTypeOf<
      Relation<Post>
    >();
  });

  it("Post.with / withRecursive return Relation<Post>", () => {
    expectTypeOf(Post.with({ recent: sql("SELECT * FROM posts") })).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.withRecursive({ tree: sql("SELECT * FROM posts") })).toMatchTypeOf<
      Relation<Post>
    >();
    expectTypeOf(Post["with"]({ recent: sql("SELECT * FROM posts") })).toMatchTypeOf<
      Relation<Post>
    >();
  });

  it("Post.invertWhere / without / only / merge return Relation<Post>", () => {
    expectTypeOf(Post.invertWhere()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.without()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.only("where")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.merge(Post.where({ published: true }))).toMatchTypeOf<Relation<Post>>();
  });

  interface PostScopes {
    visible(): PostScopes & Relation<Post>;
    hidden(): PostScopes & Relation<Post, true>;
  }
  const scoped = {} as PostScopes & Relation<Post>;
  const grouped = {} as PostScopes & Relation<Post, true>;
  const maybe = {} as PostScopes & Relation<Post, boolean>;

  it("merge reads the grouped flag of a relation typed with its scopes", () => {
    expectTypeOf(Post.all().merge(scoped)).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.all().merge(scoped.visible())).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.all().merge(grouped)).toEqualTypeOf<Relation<Post, true>>();
    expectTypeOf(Post.all().merge(maybe)).toEqualTypeOf<Relation<Post, boolean>>();
    expectTypeOf(Post.group("title").merge(scoped)).toEqualTypeOf<
      Relation<Post, true, Post, [["title", string]]>
    >();
    expectTypeOf(Post.merge(scoped)).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.merge(grouped.hidden())).toEqualTypeOf<Relation<Post, true>>();
  });

  it("a grouped calculation is a Hash keyed by group's arguments", async () => {
    const byTitle = Post.group("title");
    expectTypeOf(await byTitle.count()).toEqualTypeOf<Hash<string, number>>();
    expectTypeOf(await byTitle.sum("id")).toEqualTypeOf<Hash<string, number | bigint>>();
    expectTypeOf(await byTitle.average("id")).toEqualTypeOf<Hash<string, unknown>>();
    expectTypeOf(await byTitle.maximum("published")).toEqualTypeOf<Hash<string, boolean>>();
    expectTypeOf(await byTitle.minimum("published")).toEqualTypeOf<Hash<string, boolean>>();

    const both = Post.where({ title: "x" }).group("title").order("title").group("published");
    expectTypeOf(await both.minimum("comments.id")).toEqualTypeOf<
      Hash<[string, boolean], unknown>
    >();
    expectTypeOf(await both.regroup("published").count()).toEqualTypeOf<Hash<boolean, number>>();
    for (const [[repository, name]] of await Post.joins("x")
      .group("t.repository", "t.package")
      .minimum("p.merged_at")) {
      expectTypeOf([repository, name]).toEqualTypeOf<GroupKey[]>();
    }
    expectTypeOf(await Post.group("t.repository").maximum(sql("x"))).toEqualTypeOf<
      Hash<GroupKey, unknown>
    >();
    expectTypeOf(await byTitle.group("title").count()).toEqualTypeOf<Hash<string, number>>();
    expectTypeOf(await Post.group("title", "published", "title").count()).toEqualTypeOf<
      Hash<[string, boolean], number>
    >();
    const column = "title" as string;
    expectTypeOf(await Post.group(column).count()).toEqualTypeOf<Hash<GroupKey, number>>();
    expectTypeOf(await Post.group(column, "title").count()).toEqualTypeOf<Hash<GroupKey, number>>();
    const takesGrouped = (relation: Relation<Post, true>) => relation;
    takesGrouped(both);
  });

  it("an ungrouped minimum or maximum is the column's value", async () => {
    expectTypeOf(await Post.minimum("published")).toEqualTypeOf<boolean | null>();
    expectTypeOf(await Post.all().minimum("published")).toEqualTypeOf<boolean | null>();
    expectTypeOf(await Post.all().maximum("comments.id")).toEqualTypeOf<unknown>();
  });

  it("the package root gives Arel's nodes and the migration errors", () => {
    const length = new Arel.Nodes.NamedFunction("LENGTH", [new Arel.Nodes.Quoted("x")]);
    Post.where(length.gt(1));
    expectTypeOf(new PendingMigrationError()).toExtend<MigrationError>();
  });

  it("Post.asyncIds returns Promise<unknown[]>", () => {
    expectTypeOf(Post.asyncIds()).toMatchTypeOf<Promise<unknown[]>>();
  });

  it("this.scope(fn) infers `rel` as Relation<Self>; defaultScope same", () => {
    class Article extends Base {
      declare published: boolean;
      declare static published: () => Relation<Article>;
      declare static recent: (days: number) => Relation<Article>;

      static {
        this.attribute("published", "boolean");
        this.scope("published", function () {
          expectTypeOf(this).toMatchTypeOf<Relation<Article>>();
          return this.where({ published: true });
        });
        this.scope("recent", function (days: number) {
          expectTypeOf(this).toMatchTypeOf<Relation<Article>>();
          expectTypeOf(days).toBeNumber();
          return this;
        });
        this.defaultScope(function () {
          expectTypeOf(this).toMatchTypeOf<Relation<Article>>();
          return this.where({ published: true });
        });
      }
    }
    assertType(Article);
  });

  it("Post.all() / Post.from(...) / Post.where().not(...) preserve the generic", () => {
    expectTypeOf(Post.all()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.from("posts")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.where().not({ published: false })).toMatchTypeOf<Relation<Post>>();
  });

  it("Post.joins / distinct / none / unscoped all return Relation<Post>", () => {
    expectTypeOf(Post.joins(":comments")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.leftJoins(":comments")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.leftOuterJoins(":comments")).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.distinct()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.none()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.unscoped()).toMatchTypeOf<Relation<Post>>();
  });

  it("full chain keeps Post through multiple Relation methods", async () => {
    const rel = Post.where({ published: true }).order("id").limit(10).offset(5).distinct();
    expectTypeOf(rel).toMatchTypeOf<Relation<Post>>();
    const rows = await rel;
    expectTypeOf(rows).toEqualTypeOf<Post[]>();
    expectTypeOf(await rel.first()).toEqualTypeOf<Post | null>();
    expectTypeOf(await rel.find(1)).toEqualTypeOf<Post>();
  });

  it("awaiting .load() / .reload() resolves to the relation, not T[]", async () => {
    const rel = Post.where({ published: true });
    const loaded = await rel.load();
    expectTypeOf(loaded.isLoaded).toBeBoolean();
    const reloaded = await rel.reload();
    expectTypeOf(reloaded.isLoaded).toBeBoolean();
  });

  it("extending(mod) returns Relation<Post> & M — module methods are visible", async () => {
    const scopeMod = {
      onlyPublished(this: Relation<Post>): Relation<Post> {
        return this.where({ published: true });
      },
    };
    const rel = Post.all().extending(scopeMod);
    expectTypeOf(rel.onlyPublished).toBeFunction();
    const narrowed = rel.onlyPublished();
    expectTypeOf(narrowed).toMatchTypeOf<Relation<Post>>();
  });

  it("Post.where accepts a Record or a SQL-string + binds", () => {
    assertType(Post.where({ title: "x" }));
    assertType(Post.where("title = ?", "x"));
    assertType(Post.where().not({ published: false }));
  });

  it("a chained where(...).order(...) keeps the model type", () => {
    const rel = {} as Relation<Post>;
    expectTypeOf(rel.where({ published: true }).order("title")).toEqualTypeOf<Relation<Post>>();
  });

  it("with takes an association as a CTE, alone or in an array", () => {
    const posts = {} as AssociationProxy<Post>;
    expectTypeOf(Post.with({ cte: posts })).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.where({}).with({ cte: posts, other: [posts, Post.all()] })).toEqualTypeOf<
      Relation<Post>
    >();
    expectTypeOf(Post.withRecursive({ cte: [posts, sql("SELECT 1")] })).toEqualTypeOf<
      Relation<Post>
    >();
    expectTypeOf(Post.with({ cte: [[posts, posts], Post.all()] })).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.with({ cte: Post.all().arel() })).toEqualTypeOf<Relation<Post>>();
    // @ts-expect-error Ruby raises ArgumentError: Unsupported argument type: `SELECT 1` String
    Post.with({ cte: "SELECT 1" });
  });
});
