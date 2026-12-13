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

describe("JoinDependency nested hydration", () => {
  fixtures({});

  // prettier-ignore
  class Author extends Base {
    static { this.attribute("id", "integer"); this.attribute("name", "string"); }
  }
  // prettier-ignore
  class Comment extends Base {
    static {
      this.attribute("id", "integer"); this.attribute("post_id", "integer");
      this.attribute("body", "string"); this.attribute("author_id", "integer");
    }
  }
  // prettier-ignore
  class Post extends Base {
    static { this.attribute("id", "integer"); this.attribute("author_id", "integer"); this.attribute("title", "string"); }
  }

  beforeEach(() => {
    for (const m of [Author, Comment, Post]) {
      m._reflections = {};
    }
    restoreSeatOnFinish("Author");
    constSet(TopLevel, "Author", Author);
    DescendantsTracker.registerSubclass(Base, Author);
    restoreSeatOnFinish("Comment");
    constSet(TopLevel, "Comment", Comment);
    DescendantsTracker.registerSubclass(Base, Comment);
    restoreSeatOnFinish("Post");
    constSet(TopLevel, "Post", Post);
    DescendantsTracker.registerSubclass(Base, Post);
    Associations.hasMany.call(Post, "comments", { className: "Comment" });
    Associations.belongsTo.call(Comment, "author", { className: "Author" });
  });

  it("eager association loading grafts stashed associations to correct parent", () => {
    const jd = new JoinDependency(Post, Post.arelTable, { comments: "author" }, Nodes.OuterJoin);

    const rows = [
      aliasedRow(jd, {
        "": { id: 1, title: "Post A" },
        comments: { id: 10, post_id: 1, body: "Comment 1", author_id: 42 },
        "comments.author": { id: 42, name: "Alice" },
      }),
      aliasedRow(jd, {
        "": { id: 1, title: "Post A" },
        comments: { id: 11, post_id: 1, body: "Comment 2", author_id: 42 },
        "comments.author": { id: 42, name: "Alice" },
      }),
    ];

    const parents = jd.instantiate(resultFromRowHashes(rows));

    expect(parents).toHaveLength(1);
    const post = parents[0];

    const commentsProxy = post.association("comments");
    expect(commentsProxy.target).toHaveLength(2);

    const comment1 = commentsProxy.target[0];
    const comment2 = commentsProxy.target[1];

    const authorProxy1 = comment1.association("author");
    const authorProxy2 = comment2.association("author");
    expect(authorProxy1?.target).toBeDefined();
    expect(authorProxy1?.target.readAttribute("name")).toBe("Alice");
    expect(authorProxy2?.target).toBeDefined();
    expect(authorProxy1?.target).toBe(authorProxy2?.target);

    expect(comment1.association("author").target).toBeDefined();
    expect(post.isAssociationCached("author")).toBe(false);
  });

  it("eager association loading with cascaded two levels and one level", () => {
    const jd = new JoinDependency(Post, Post.arelTable, { comments: "author" }, Nodes.OuterJoin);

    const rows = [
      aliasedRow(jd, {
        "": { id: 1, title: "Post A" },
        comments: { id: 10, post_id: 1, body: "C1", author_id: 42 },
        "comments.author": { id: 42, name: "Alice" },
      }),
      aliasedRow(jd, {
        "": { id: 2, title: "Post B" },
        comments: { id: 20, post_id: 2, body: "C2", author_id: 42 },
        "comments.author": { id: 42, name: "Alice" },
      }),
    ];

    const parents = jd.instantiate(resultFromRowHashes(rows));
    expect(parents).toHaveLength(2);
    const a1 = parents[0].association("comments").target[0].association("author")?.target;
    const a2 = parents[1].association("comments").target[0].association("author")?.target;
    expect(a1).toBeDefined();
    expect(a1).toBe(a2);
  });

  it("nested records are not readonly by default when no reflection scope marks readonly", () => {
    const jd = new JoinDependency(Post, Post.arelTable, "comments", Nodes.OuterJoin);
    const rows = [
      aliasedRow(jd, {
        "": { id: 1, title: "Post A" },
        comments: { id: 10, post_id: 1, body: "C1", author_id: null },
      }),
    ];
    const parents = jd.instantiate(resultFromRowHashes(rows));
    const comment = parents[0].association("comments").target[0];
    expect(comment._readonly).toBeFalsy();
  });
});
