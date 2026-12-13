import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect, beforeEach } from "vitest";
import { Base } from "../../../lib/index.js";
import { clearReflectionsCache } from "../../../lib/reflection.js";
import { restoreSeatOnFinish } from "../../support/restore-seat-on-finish.js";
import { fixtures } from "../../support/use-fixtures.js";
import { JoinDependency } from "../../../lib/associations/join-dependency.js";
import { aliasTrackerFor } from "../../support/join-dependency-paths.js";
import * as Arel from "@blazetrails/arel";
import { Nodes, Table } from "@blazetrails/arel";

describe("JoinDependency walk() deduplication", () => {
  fixtures({});

  class Post extends Base {
    static {
      this.attribute("title", "string");
    }
  }

  class Comment extends Base {
    static {
      this.attribute("post_id", "integer");
      this.attribute("author_id", "integer");
      this.attribute("body", "string");
    }
  }

  class Author extends Base {
    static {
      this.attribute("name", "string");
    }
  }

  class Like extends Base {
    static {
      this.attribute("comment_id", "integer");
    }
  }

  beforeEach(() => {
    for (const m of [Post, Comment, Author, Like]) {
      (m as any)._reflections = {};
      clearReflectionsCache(m);
    }
    restoreSeatOnFinish("Post");
    constSet(TopLevel, "Post", Post);
    DescendantsTracker.registerSubclass(Base, Post);
    restoreSeatOnFinish("Comment");
    constSet(TopLevel, "Comment", Comment);
    DescendantsTracker.registerSubclass(Base, Comment);
    restoreSeatOnFinish("Author");
    constSet(TopLevel, "Author", Author);
    DescendantsTracker.registerSubclass(Base, Author);
    constSet(TopLevel, "Like", Like);
    DescendantsTracker.registerSubclass(Base, Like);

    Post.hasMany("comments", { className: "Comment" });
    Comment.belongsTo("author", { className: "Author" });
    Comment.hasMany("likes", { className: "Like" });
    Post.hasMany("commentLikes", { through: "comments", source: "likes", className: "Like" });
  });

  it("deduplicates a matched has_many :through subtree across joinsToAdd", () => {
    const jd1 = new JoinDependency(Post, Post.arelTable, "commentLikes", Nodes.OuterJoin);
    const jd2 = new JoinDependency(Post, Post.arelTable, "commentLikes", Nodes.OuterJoin);

    const joins = jd1.joinConstraints([jd2], aliasTrackerFor(jd1), []);
    const tables = joins.map((j) => {
      const t = j.left;
      return (t as any).tableAlias ?? (t as any).name;
    });
    expect(joins).toHaveLength(2);
    expect(tables.filter((t) => t === "comments")).toHaveLength(1);
    expect(tables.filter((t) => t === "likes")).toHaveLength(1);
  });

  it("deduplicates shared subtree when merging two JoinDependencies", () => {
    const jd1 = new JoinDependency(Post, Post.arelTable, { comments: "author" }, Nodes.OuterJoin);

    const jd2 = new JoinDependency(Post, Post.arelTable, { comments: "likes" }, Nodes.OuterJoin);

    const joins = jd1.joinConstraints([jd2], aliasTrackerFor(jd1), []);

    const joinTables = joins.map((j) => {
      const outerJoin = j;
      const table = outerJoin.left;
      return (table as any).tableAlias ?? (table as any).name;
    });

    const commentJoins = joinTables.filter((t) => t === "comments");
    expect(commentJoins).toHaveLength(1);

    expect(joins).toHaveLength(3);
  });

  it("emits all joins when JoinDependencies share no subtree", () => {
    const jd1 = new JoinDependency(Post, Post.arelTable, "comments", Nodes.OuterJoin);

    class Tag extends Base {
      static {
        this.attribute("post_id", "integer");
      }
    }
    (Tag as any)._reflections = {};
    clearReflectionsCache(Tag);
    restoreSeatOnFinish("Tag");
    constSet(TopLevel, "Tag", Tag);
    DescendantsTracker.registerSubclass(Base, Tag);
    Post.hasMany("tags", { className: "Tag" });

    const jd2 = new JoinDependency(Post, Post.arelTable, "tags", Nodes.OuterJoin);

    const joins = jd1.joinConstraints([jd2], aliasTrackerFor(jd1), []);

    expect(joins).toHaveLength(2);
  });

  it("does not duplicate shared intermediate join on second merge", () => {
    const jd1 = new JoinDependency(Post, Post.arelTable, { comments: "author" }, Nodes.OuterJoin);

    const jd2 = new JoinDependency(Post, Post.arelTable, { comments: "likes" }, Nodes.OuterJoin);

    const jd3 = new JoinDependency(Post, Post.arelTable, "comments", Nodes.OuterJoin);

    const joins = jd1.joinConstraints([jd2, jd3], aliasTrackerFor(jd1), []);

    const joinTables = joins.map((j) => {
      const table = j.left;
      return (table as any).tableAlias ?? (table as any).name;
    });

    const commentJoins = joinTables.filter((t) => t === "comments");
    expect(commentJoins).toHaveLength(1);
    expect(joins).toHaveLength(3);
  });

  it("rebinds ON predicates to merged parent alias when table names collide", () => {
    clearReflectionsCache(Post);
    Post.hasMany("reviews", { className: "Comment" });

    const jd1 = new JoinDependency(Post, Post.arelTable, ["comments", "reviews"], Nodes.OuterJoin);

    const jd2 = new JoinDependency(Post, Post.arelTable, { reviews: "likes" }, Nodes.OuterJoin);

    const joins = jd1.joinConstraints([jd2], aliasTrackerFor(jd1), []);

    const likesJoin = joins.find((j): j is Nodes.OuterJoin => {
      const table = j.left;
      return (table as any).name === "likes" || (table as any).tableAlias === "likes";
    });
    expect(likesJoin).toBeDefined();

    const onNode = likesJoin!.right as Nodes.On;
    const referencedTables = new Set<string>();
    function collectTableRefs(node: unknown): void {
      if (node instanceof Arel.Attribute) {
        const rel = (node as any).relation;
        if (rel) referencedTables.add(rel.tableAlias ?? rel.name);
        return;
      }
      if (node && typeof node === "object") {
        for (const key of ["left", "right", "expr", "children"]) {
          const val = (node as any)[key];
          if (Array.isArray(val)) val.forEach(collectTableRefs);
          else if (val) collectTableRefs(val);
        }
      }
    }
    collectTableRefs(onNode.expr);

    const jd1ReviewsJoin = joins.find((j): j is Nodes.OuterJoin => {
      const table = j.left as Table | Nodes.TableAlias;
      const realName = table instanceof Nodes.TableAlias ? table.tableName : table.name;
      const alias = String(table.tableAlias ?? table.name);
      return realName === "comments" && alias !== "comments";
    });
    expect(jd1ReviewsJoin).toBeDefined();

    const jd1ReviewsTable = jd1ReviewsJoin!.left as Table | Nodes.TableAlias;
    const jd1ReviewsAlias = String(jd1ReviewsTable.tableAlias ?? jd1ReviewsTable.name);
    expect(referencedTables).toContain(jd1ReviewsAlias);
    expect(referencedTables).toContain("likes");
    expect(referencedTables).not.toContain("comments");
  });
});
