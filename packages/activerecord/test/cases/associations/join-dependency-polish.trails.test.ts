import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect, beforeEach } from "vitest";
import { Base } from "../../../lib/index.js";
import { Associations } from "../../../lib/associations.js";
import { restoreSeatOnFinish } from "../../support/restore-seat-on-finish.js";
import { fixtures } from "../../support/use-fixtures.js";
import { JoinDependency } from "../../../lib/associations/join-dependency.js";
import { aliasTrackerFor } from "../../support/join-dependency-paths.js";
import { JoinBase } from "../../../lib/associations/join-dependency/join-base.js";
import { Nodes, Table } from "@blazetrails/arel";

fixtures({});

describe("JoinBase.table", () => {
  class Post extends Base {
    static {
      this.attribute("title", "string");
    }
  }

  beforeEach(() => {
    (Post as any)._reflections = {};
    restoreSeatOnFinish("Post");
    constSet(TopLevel, "Post", Post);
    DescendantsTracker.registerSubclass(Base, Post);
  });

  it("returns the Arel Table passed at construction", () => {
    const arelTable = Post.arelTable;
    const joinBase = new JoinBase(Post, arelTable);
    expect(joinBase.table).toBe(arelTable);
    expect(joinBase.table).toBeInstanceOf(Table);
    expect(joinBase.table.name).toBe(Post.tableName);
  });

  it("is accessible via joinRoot on JoinDependency", () => {
    const jd = new JoinDependency(Post, Post.arelTable, [], Nodes.OuterJoin);
    expect(jd.joinRoot.table).toBeInstanceOf(Table);
    expect(jd.joinRoot.table.name).toBe(Post.tableName);
  });
});

describe("joinType propagation in joinConstraints", () => {
  class Post extends Base {
    static {
      this.attribute("title", "string");
    }
  }

  class Comment extends Base {
    static {
      this.attribute("postId", "integer");
      this.attribute("body", "string");
    }
  }

  beforeEach(() => {
    for (const m of [Post, Comment]) {
      (m as any)._reflections = {};
    }
    restoreSeatOnFinish("Post");
    constSet(TopLevel, "Post", Post);
    DescendantsTracker.registerSubclass(Base, Post);
    restoreSeatOnFinish("Comment");
    constSet(TopLevel, "Comment", Comment);
    DescendantsTracker.registerSubclass(Base, Comment);
    Associations.hasMany.call(Post, "comments", { className: "Comment" });
  });

  it("emits InnerJoin when joinType is InnerJoin", () => {
    const jd = new JoinDependency(Post, Post.arelTable, "comments", Nodes.InnerJoin);

    const joins = jd.joinConstraints([], aliasTrackerFor(jd), []);
    expect(joins.length).toBeGreaterThan(0);
    for (const join of joins) {
      expect(join).toBeInstanceOf(Nodes.InnerJoin);
    }
  });

  it("emits OuterJoin when joinType is OuterJoin", () => {
    const jd = new JoinDependency(Post, Post.arelTable, "comments", Nodes.OuterJoin);

    const joins = jd.joinConstraints([], aliasTrackerFor(jd), []);
    expect(joins.length).toBeGreaterThan(0);
    for (const join of joins) {
      expect(join).toBeInstanceOf(Nodes.OuterJoin);
    }
  });
});
