import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect, beforeEach } from "vitest";
import { Base } from "../../../lib/index.js";
import { Associations } from "../../../lib/associations.js";
import { aliasedRow } from "../../support/join-dependency-aliased-row.js";
import { restoreSeatOnFinish } from "../../support/restore-seat-on-finish.js";
import { fixtures } from "../../support/use-fixtures.js";
import { JoinDependency } from "../../../lib/associations/join-dependency.js";
import { Nodes } from "@blazetrails/arel";
import { resultFromRowHashes } from "../../support/result-from-row-hashes.js";

describe("JoinDependency extra columns in instantiate", () => {
  fixtures({});

  class Post extends Base {
    static {
      this.attribute("id", "integer");
      this.attribute("author_id", "integer");
      this.attribute("title", "string");
    }
  }

  class Comment extends Base {
    static {
      this.attribute("id", "integer");
      this.attribute("post_id", "integer");
      this.attribute("body", "string");
    }
  }

  beforeEach(() => {
    for (const m of [Post, Comment]) {
      m._reflections = {};
    }
    restoreSeatOnFinish("Post");
    constSet(TopLevel, "Post", Post);
    DescendantsTracker.registerSubclass(Base, Post);
    restoreSeatOnFinish("Comment");
    constSet(TopLevel, "Comment", Comment);
    DescendantsTracker.registerSubclass(Base, Comment);
    Associations.hasMany.call(Post, "comments", { className: "Comment" });
  });

  it("merges non-aliased columns into the parent record", () => {
    const jd = new JoinDependency(Post, Post.arelTable, "comments", Nodes.OuterJoin);

    const rows = [
      {
        ...aliasedRow(jd, {
          "": { id: 1, title: "First Post" },
          comments: { id: 10, post_id: 1, body: "Nice" },
        }),
        comment_count: 5,
      },
      {
        ...aliasedRow(jd, {
          "": { id: 1, title: "First Post" },
          comments: { id: 11, post_id: 1, body: "Great" },
        }),
        comment_count: 5,
      },
      {
        ...aliasedRow(jd, {
          "": { id: 2, title: "Second Post" },
          comments: { id: 12, post_id: 2, body: "Cool" },
        }),
        comment_count: 1,
      },
    ];

    const parents = jd.instantiate(resultFromRowHashes(rows));

    expect(parents).toHaveLength(2);
    expect(parents[0]._readAttribute("comment_count")).toBe(5);
    expect(parents[1]._readAttribute("comment_count")).toBe(1);
  });

  it("does not assign extra columns to child records", () => {
    const jd = new JoinDependency(Post, Post.arelTable, "comments", Nodes.OuterJoin);

    const rows = [
      {
        ...aliasedRow(jd, {
          "": { id: 1, title: "Post" },
          comments: { id: 10, post_id: 1, body: "Hello" },
        }),
        extra_col: "extra_value",
      },
    ];

    const parents = jd.instantiate(resultFromRowHashes(rows));
    const children = parents[0].association("comments").target;

    expect(children).toHaveLength(1);
    expect(children[0]._readAttribute("extra_col")).toBeNull();
  });

  it("works with no extra columns (no regression)", () => {
    const jd = new JoinDependency(Post, Post.arelTable, "comments", Nodes.OuterJoin);

    const rows = [
      aliasedRow(jd, {
        "": { id: 1, title: "Post" },
        comments: { id: 10, post_id: 1, body: "Hi" },
      }),
    ];

    const parents = jd.instantiate(resultFromRowHashes(rows));

    expect(parents).toHaveLength(1);
    expect(parents[0]._readAttribute("title")).toBe("Post");
  });
});
