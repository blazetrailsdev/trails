import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect, beforeEach } from "vitest";
import { Base } from "../../../lib/index.js";
import { Associations } from "../../../lib/associations.js";
import { aliasedRow } from "../../support/join-dependency-aliased-row.js";
import { restoreSeatOnFinish } from "../../support/restore-seat-on-finish.js";
import { fixtures } from "../../support/use-fixtures.js";
import { Edge } from "../../models/edge.js";
import { CpkBook } from "../../models/cpk.js";
import { JoinDependency } from "../../../lib/associations/join-dependency.js";
import { Nodes } from "@blazetrails/arel";
import { resultFromRowHashes } from "../../support/result-from-row-hashes.js";

describe("JoinDependency dedupes duplicate join rows", () => {
  fixtures({});

  class Comment extends Base {
    static {
      this.attribute("id", "integer");
      this.attribute("post_id", "integer");
      this.attribute("body", "string");
    }
  }

  class Post extends Base {
    static {
      this.attribute("id", "integer");
      this.attribute("author_id", "integer");
      this.attribute("title", "string");
    }
  }

  class Reader extends Base {
    static {
      this.attribute("id", "integer");
      this.attribute("post_id", "integer");
    }
  }

  beforeEach(() => {
    for (const m of [Comment, Post, Reader]) {
      m._reflections = {};
    }
    restoreSeatOnFinish("Comment");
    constSet(TopLevel, "Comment", Comment);
    DescendantsTracker.registerSubclass(Base, Comment);
    restoreSeatOnFinish("Post");
    constSet(TopLevel, "Post", Post);
    DescendantsTracker.registerSubclass(Base, Post);
    restoreSeatOnFinish("Reader");
    constSet(TopLevel, "Reader", Reader);
    DescendantsTracker.registerSubclass(Base, Reader);
    Associations.hasMany.call(Post, "comments", { className: "Comment" });
    Associations.belongsTo.call(Reader, "post", { className: "Post" });
  });

  it("collapses repeated child join rows to one instance for a single parent", () => {
    const jd = new JoinDependency(Post, Post.arelTable, "comments", Nodes.OuterJoin);

    const row = aliasedRow(jd, {
      "": { id: 1, title: "foo" },
      comments: { id: 10, post_id: 1, body: "hmm" },
    });
    const rows = [row, { ...row }];

    const parents = jd.instantiate(resultFromRowHashes(rows));

    expect(parents).toHaveLength(1);
    const comments = parents[0].association("comments")?.target;
    expect(comments).toHaveLength(1);
    expect(comments[0]._readAttribute("id")).toBe(10);
  });

  it("collapses equal rows to one parent when the root has no primary key", () => {
    constSet(TopLevel, "Edge", Edge);
    const jd = new JoinDependency(Edge, Edge.arelTable, [], Nodes.OuterJoin);

    const row = aliasedRow(jd, { "": { source_id: 1, sink_id: 2 } });
    const rows = [row, { ...row }, aliasedRow(jd, { "": { source_id: 1, sink_id: 3 } })];

    const parents = jd.instantiate(resultFromRowHashes(rows));

    expect(parents.map((e) => e._readAttribute("sink_id"))).toEqual([2, 3]);

    const bigRow = aliasedRow(jd, { "": { source_id: 9007199254740993n, sink_id: null } });
    const undefinedRow = aliasedRow(jd, {
      "": { source_id: 9007199254740993n, sink_id: undefined },
    });
    const distinct = jd.instantiate(resultFromRowHashes([bigRow, { ...bigRow }, undefinedRow]));
    expect(distinct).toHaveLength(2);

    const valued = (bytes: number[], at: number) => ({
      ...aliasedRow(jd, { "": { source_id: 1, sink_id: 2 } }),
      blob: new Uint8Array(bytes),
      at: new Date(at),
    });
    const byValue = jd.instantiate(
      resultFromRowHashes([valued([1, 2], 0), valued([1, 2], 0), valued([1, 3], 0)]),
    );
    expect(byValue).toHaveLength(2);
  });

  it("keys composite primary keys by the value array, not a delimited string", () => {
    const jd = new JoinDependency(CpkBook, CpkBook.arelTable, [], Nodes.OuterJoin);

    const rows = [
      aliasedRow(jd, { "": { author_id: "a\u0000b", id: "c" } }),
      aliasedRow(jd, { "": { author_id: "a", id: "b\u0000c" } }),
      aliasedRow(jd, { "": { author_id: "a", id: "b\u0000c" } }),
    ];

    expect(jd.instantiate(resultFromRowHashes(rows))).toHaveLength(2);

    const binaryRows = [
      aliasedRow(jd, { "": { author_id: new Uint8Array([1, 2]), id: 1 } }),
      aliasedRow(jd, { "": { author_id: new Uint8Array([1, 2]), id: 1 } }),
    ];
    expect(jd.instantiate(resultFromRowHashes(binaryRows))).toHaveLength(1);
  });

  it("shares one child instance across distinct parents joined to the same record", () => {
    const jd = new JoinDependency(Reader, Reader.arelTable, { post: "comments" }, Nodes.OuterJoin);

    const rows = [
      aliasedRow(jd, {
        "": { id: 1, post_id: 5 },
        post: { id: 5, title: "foo" },
        "post.comments": { id: 10, post_id: 5, body: "lol" },
      }),
      aliasedRow(jd, {
        "": { id: 2, post_id: 5 },
        post: { id: 5, title: "foo" },
        "post.comments": { id: 10, post_id: 5, body: "lol" },
      }),
    ];

    const parents = jd.instantiate(resultFromRowHashes(rows));

    expect(parents).toHaveLength(2);
    const post0 = parents[0].association("post")?.target;
    const post1 = parents[1].association("post")?.target;
    expect(post0).toBe(post1);

    const comments0 = post0.association("comments")?.target;
    const comments1 = post1.association("comments")?.target;
    expect(comments0).toHaveLength(1);
    expect(comments1).toHaveLength(1);
    expect(comments0[0]).toBe(comments1[0]);
    expect(comments0[0]._readAttribute("id")).toBe(10);
  });
});
