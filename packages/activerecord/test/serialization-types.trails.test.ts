import { describe, it, expectTypeOf } from "vitest";

import { Base } from "../lib/index.js";
import type { CollectionProxy } from "../lib/associations/collection-proxy.js";

class Comment extends Base {
  declare id: number;
  declare body: string;
}

class Post extends Base {
  declare id: number;
  declare title: string;
  declare author: Promise<Post | null> | Post | null;
  declare comments: CollectionProxy<Comment>;
}

describe("typed serializableHash / asJson", () => {
  it("types only: without as const", () => {
    expectTypeOf((post: Post) => {
      expectTypeOf(post.asJson({ only: ["id"] })).toExtend<{ id: number }>();
      expectTypeOf(post.serializableHash({ only: ["id", "title"] })).toExtend<{
        id: number;
        title: string;
      }>();
    }).toBeFunction();
  });

  it("types an included collection as an array", () => {
    expectTypeOf(async (post: Post) => {
      const hash = await post.serializableHash({ include: "comments" });
      expectTypeOf(hash.comments).toEqualTypeOf<{ id: number; body: string }[]>();
      expectTypeOf(await post.serializableHash()).toEqualTypeOf<{ id: number; title: string }>();
    }).toBeFunction();
  });

  it("rejects a misspelled only: key", () => {
    expectTypeOf((post: Post) => {
      // @ts-expect-error "idd" is not an attribute of Post
      post.asJson({ only: ["idd"] });
      // @ts-expect-error "idd" is not an attribute of Post
      post.serializableHash({ only: "idd" });
    }).toBeFunction();
  });

  it("falls back to the untyped hash for computed options", () => {
    expectTypeOf((post: Post) => {
      const only: string[] = ["id"];
      expectTypeOf(post.serializableHash({ only })).toEqualTypeOf<Record<string, unknown>>();
    }).toBeFunction();
  });

  it("wraps the result under a string root", () => {
    expectTypeOf(async (post: Post) => {
      const json = await post.asJson({ root: "post", only: ["id"] });
      expectTypeOf(json).toEqualTypeOf<{ post: { id: number } }>();
    }).toBeFunction();
  });
});
