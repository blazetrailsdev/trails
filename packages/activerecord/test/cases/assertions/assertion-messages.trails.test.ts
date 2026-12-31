import { describe, expect, it } from "vitest";
import {
  assertEmpty,
  assertIncludes,
  assertNil,
  assertNotEmpty,
  assertNotIncludes,
  assertPredicate,
  assertSame,
} from "@blazetrails/activesupport/testing/assertions";
import { Author } from "../../models/author.js";
import { Post } from "../../models/post.js";
import { fixtures } from "../../support/use-fixtures.js";

const RELATION = "#<ActiveRecord::Relation [#<Post ";

describe("the message of an assertion that fails on an unloaded relation", () => {
  const { self } = fixtures(["authors", "posts"]);

  it("shows the records when the assertion awaits its answer", async () => {
    const post = (await Post.first())!;
    const none = Post.where({ id: -1 });

    await expect(assertEmpty(Post.limit(1))).rejects.toThrow(`Expected ${RELATION}`);
    await expect(assertEmpty(Post.limit(1), "custom")).rejects.toThrow(
      /^custom\.\nExpected .*\]> to be empty\.$/s,
    );
    await expect(assertNotEmpty(none)).rejects.toThrow(
      "Expected #<ActiveRecord::Relation []> to not be empty.",
    );
    await expect(assertIncludes(none, post)).rejects.toThrow(
      `Expected #<ActiveRecord::Relation []> to include ${post.inspect()}.`,
    );
    await expect(assertNotIncludes(Post.where({ id: post.id }), post)).rejects.toThrow(
      `Expected ${RELATION}`,
    );
  });

  it("starts no query when the assertion is synchronous", async () => {
    const author = (await Author.first())!;
    for (const relation of [Post.all(), author.posts]) {
      const sql = await self().captureSql({}, async () => {
        for (const failing of [
          () => assertNil(relation),
          () => assertPredicate(relation, () => false),
          () => assertSame(relation, null),
        ]) {
          expect(failing).toThrow(/^Expected (?:nil to be the same as )?#<[\w:]+:0x/);
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      expect(sql).toEqual([]);
    }
  });

  it("shows the records of a loaded association to a synchronous assertion", async () => {
    const author = (await Author.first())!;
    await author.posts.load();
    expect(() => assertNil(author.posts)).toThrow(
      "Expected #<ActiveRecord::Associations::CollectionProxy [#<",
    );
  });

  it("shows the built records of a new owner, which need no query", async () => {
    const author = new Author();
    const post = author.posts.build({ title: "Built" });
    const inspected = `#<ActiveRecord::Associations::CollectionProxy [${post.inspect()}]>`;
    expect(() => assertNil(author.posts)).toThrow(`Expected ${inspected} to be nil.`);

    const other = new Author();
    const built = other.posts.build({ title: "Built" });
    expect(await other.posts.inspect()).toBe(
      `#<ActiveRecord::Associations::CollectionProxy [${built.inspect()}]>`,
    );
  });
});
