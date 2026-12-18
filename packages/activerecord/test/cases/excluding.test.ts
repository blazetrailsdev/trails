import { describe, it, expect } from "vitest";
import "../../lib/index.js";
import {
  assertEmpty,
  assertIncludes,
  assertNotEmpty,
  assertNotIncludes,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { assertQueriesCount } from "../../lib/testing/query-assertions.js";
import { fixtures } from "../support/use-fixtures.js";
import type { Relation } from "../../lib/relation.js";
import { Post } from "../models/post.js";
import { Comment } from "../models/comment.js";
import { CpkBook } from "../models/cpk.js";

const ids = (records: { id: unknown }[]) => records.map((r) => r.id);

constSet(TopLevel, "Post", Post);
constSet(TopLevel, "Comment", Comment);

async function assertNoExcludes(post: Post, relation: Relation<Post>) {
  expect(ids(await relation)).toContain(post.id);
  expect(await relation.count()).toBe(await Post.count());
}

describe("ExcludingTest", () => {
  const { self, posts, comments, cpkBooks } = fixtures(["posts", "comments", "cpkBooks"]);

  it("result set does not include single excluded record", async () => {
    const post = posts("welcome");

    expect(ids(await Post.excluding(post))).not.toContain(post.id);
    expect(ids(await Post.excluding(post))).not.toContain(post.id);

    expect(ids(await Post.without(post))).not.toContain(post.id);
  });

  it("result set does not include collection of excluded records", async () => {
    const post = posts("welcome");
    const thinking = posts("thinking");

    const relationIds = ids(await Post.excluding(post, thinking));
    expect(relationIds).not.toContain(post.id);
    expect(relationIds).not.toContain(thinking.id);
  });

  it("result set does not include collection of excluded records from a query", async () => {
    const post = posts("welcome");
    const query = Post.where({ id: post });

    await self().assertQueriesMatch(
      new RegExp(`SELECT ${regexpEscape(self().quoteTableName("posts.id"))} FROM`),
      {},
      async () => {
        const records = await Post.excluding(query);

        expect(ids(records)).not.toContain(post.id);
      },
    );
  });

  it("result set does not include collection of excluded records from a loaded query", async () => {
    const post = posts("welcome");
    const query = await Post.where({ id: post }).load();

    let records: Post[] = [];
    await assertQueriesCount(1, async () => {
      records = await Post.excluding(query);
    });

    expect(ids(records)).not.toContain(post.id);
  });

  it("result set does not include collection of excluded records and queries", async () => {
    const post = posts("welcome");
    const thinking = posts("thinking");

    let records: Post[] = [];
    await assertQueriesCount(2, async () => {
      records = await Post.excluding(post, Post.where({ id: thinking }));
    });

    expect(ids(records)).not.toContain(post.id);
    expect(ids(records)).not.toContain(thinking.id);
  });

  it("result set through association does not include single excluded record", async () => {
    const post = posts("welcome");
    const commentGreetings = comments("greetings");
    const commentMoreGreetings = comments("more_greetings");

    const relationIds = ids(await post.comments.excluding(commentGreetings));
    expect(relationIds).not.toContain(commentGreetings.id);
    expect(relationIds).toContain(commentMoreGreetings.id);
  });

  it("result set through association does not include collection of excluded records", async () => {
    const post = posts("welcome");
    const commentGreetings = comments("greetings");
    const commentMoreGreetings = comments("more_greetings");

    const relationIds = ids(
      await post.comments.excluding([commentGreetings, commentMoreGreetings]),
    );
    expect(relationIds).not.toContain(commentGreetings.id);
    expect(relationIds).not.toContain(commentMoreGreetings.id);
  });

  it("result set through association does not include collection of excluded records from a relation", async () => {
    const post = posts("welcome");
    const relation = post.comments;

    await self().assertQueriesMatch(
      new RegExp(`SELECT ${regexpEscape(self().quoteTableName("comments.id"))} FROM`),
      {},
      async () => {
        const records = await Comment.excluding(relation);

        const postComments = await post.comments;

        assertNotEmpty(records);
        assertNotEmpty(postComments);
        assertEmpty(records.filter((r) => ids(postComments).includes(r.id)));
      },
    );
  });

  it("result set through association does not include collection of excluded records from a loaded relation", async () => {
    const post = posts("welcome");
    const relation = await post.comments.load();

    let records: Comment[] = [];
    await assertQueriesCount(1, async () => {
      records = await Comment.excluding(relation);
    });

    const postComments = await post.comments;

    assertNotEmpty(records);
    assertNotEmpty(postComments);
    assertEmpty(records.filter((r) => ids(postComments).includes(r.id)));
  });

  it("does not exclude records when no arguments", async () => {
    const post = posts("welcome");

    await assertNoExcludes(post, Post.excluding());
    await assertNoExcludes(post, Post.excluding(null));
    await assertNoExcludes(post, Post.excluding([]));
    await assertNoExcludes(post, Post.excluding([null]));
  });

  it("raises on record from different class", async () => {
    const post = posts("welcome");

    let error = await assertRaises([ArgumentError], {}, () =>
      Post.excluding(post, comments("greetings")),
    );
    expect(error.message).toBe(
      "You must only pass a single or collection of Post objects to #excluding.",
    );

    error = await assertRaises([ArgumentError], {}, () =>
      Post.without(post, comments("greetings")),
    );
    expect(error.message).toBe(
      "You must only pass a single or collection of Post objects to #without.",
    );
  });

  it("result set does not include excluded records for a composite primary key model", async () => {
    const excluded = cpkBooks("cpk_great_author_first_book");
    const other = cpkBooks("cpk_great_author_second_book");
    const relation = CpkBook.where({ author_id: excluded.author_id }).excluding(excluded);

    assertNotIncludes(await relation, excluded);
    assertIncludes(await relation, other);
  });

  it("result set does not include excluded records from a query for a composite primary key model", async () => {
    const excluded = cpkBooks("cpk_great_author_first_book");
    const other = cpkBooks("cpk_great_author_second_book");
    const query = CpkBook.where({ id: excluded.id });
    const relation = CpkBook.where({ author_id: excluded.author_id }).excluding(query);

    assertNotIncludes(await relation, excluded);
    assertIncludes(await relation, other);
  });
});
