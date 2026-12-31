import { describe, it, expect } from "vitest";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { fixtures } from "../../../support/use-fixtures.js";
import { Preloader } from "../../../../lib/associations/preloader.js";
import { Batch } from "../../../../lib/associations/preloader/batch.js";
import { Author } from "../../../models/author.js";
import type { Relation } from "../../../../lib/relation.js";
import { Post } from "../../../models/post.js";
import { LoaderQuery } from "../../../../lib/associations/preloader/association.js";

constSet(TopLevel, "Author", Author);

const scopeWith = (where: unknown[]) => ({
  tableName: "posts",
  model: { tableName: "posts", connectionSpecificationName: "ActiveRecord::Base" },
  valuesForQueries: () => ({ where }),
});

describe("Preloader::Association::LoaderQuery", () => {
  it("keys a bigint as the Integer it is, not as a String", () => {
    const big = new LoaderQuery(scopeWith([9223372036854775808n]), "author_id");
    const same = new LoaderQuery(scopeWith([9223372036854775808n]), "author_id");
    const str = new LoaderQuery(scopeWith(["9223372036854775808"]), "author_id");
    expect(big.eql(same)).toBe(true);
    expect(big.hash()).toBe(same.hash());
    expect(big.eql(str)).toBe(false);
    expect(big.hash()).not.toBe(str.hash());
    const float = new LoaderQuery(scopeWith([Number(9223372036854775808n)]), "author_id");
    expect(big.eql(float)).toBe(true);
    expect(big.hash()).not.toBe(float.hash());
    expect(new LoaderQuery(scopeWith([1n]), "author_id").hash()).toBe(
      new LoaderQuery(scopeWith([1]), "author_id").hash(),
    );
  });

  describe("with a real scope", () => {
    const { authors, self } = fixtures(["authors", "posts"]);

    it("compares two separately built equal scopes as equal", async () => {
      const loaderFor = async () =>
        (
          await new Preloader({
            records: [authors("david")],
            associations: ["posts"],
            associateByDefault: false,
          }).loaders()
        )[0];
      const [a, b] = [await loaderFor(), await loaderFor()];
      expect(a.loaderQuery().eql(b.loaderQuery())).toBe(true);
      expect(a.loaderQuery().hash()).toBe(b.loaderQuery().hash());
    });

    it("groups loaders whose scopes carry equal where clauses, and separates unequal ones", async () => {
      const loaders = await new Preloader({
        records: [authors("david")],
        associations: ["thinkingPosts", "thinkingPosts", "welcomePosts"],
        associateByDefault: false,
      }).loaders();
      const grouped = groupBy(loaders, (loader) => loader.loaderQuery());
      expect([...grouped.values()].map((similar) => similar.length)).toEqual([2, 1]);
    });

    it("compares the relations of two CTEs by their SQL", async () => {
      const query = (id: number) =>
        new LoaderQuery(Post.with({ cte: Post.where({ id }) }), "author_id");
      expect(query(1).eql(query(1))).toBe(true);
      expect(query(1).eql(query(2))).toBe(false);
    });

    it("preloads each scope that holds its own relation in a CTE with its own query", async () => {
      const author = await Author.find(1);
      const shared = Post.where({ id: 1 });
      const preload = async (ctes: [Relation<Post, boolean>, Relation<Post, boolean>]) => {
        const records = [await Author.find(1), await Author.find(1)];
        const preloaders = ctes.map(
          (cte, i) =>
            new Preloader({
              records: [records[i]],
              associations: ["posts"],
              scope: Post.with({ cte }),
              associateByDefault: false,
            }),
        );
        const sql = await self().captureSql({}, () => new Batch(preloaders).call());
        return sql.length;
      };
      expect(await preload([shared, shared])).toBe(1);
      expect(await preload([Post.where({ id: 1 }), Post.where({ id: 1 })])).toBe(2);
      expect(await preload([Post.where({ id: 1 }), Post.where({ id: 2 })])).toBe(2);
      const nested = () => author.posts.where({ id: 1 });
      expect(await preload([nested(), nested()])).toBe(2);
    });
  });
});
