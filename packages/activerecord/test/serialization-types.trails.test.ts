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

class RootedPost extends Post {
  static override includeRootInJson = true as const;
  declare ["constructor"]: typeof RootedPost;
}

class NamedRootPost extends Post {
  static override includeRootInJson = "entry" as const;
  declare ["constructor"]: typeof NamedRootPost;
}

class WideRootPost extends Post {
  static override includeRootInJson: string = "entry";
  declare ["constructor"]: typeof WideRootPost;
}

class MaybeRootPost extends Post {
  static override includeRootInJson: boolean = true;
  declare ["constructor"]: typeof MaybeRootPost;
}

describe("typed serializableHash", () => {
  it("types only: without as const", () => {
    expectTypeOf((post: Post) => {
      expectTypeOf(post.serializableHash({ only: ["id"] })).toExtend<{ id: number }>();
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
      post.serializableHash({ only: ["idd"] });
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
});

describe("render({ json }) body types", () => {
  type Controller = import("@blazetrails/actionpack").ActionController.Base;
  type RenderJson<J> = import("@blazetrails/actionpack").RenderJson<J>;
  const jsonOf = <J>(
    controller: Controller,
    ..._args: Parameters<typeof controller.render<string, J>>
  ): RenderJson<J> => null as unknown as RenderJson<J>;

  it("types a bare model as its no-option serializable hash", () => {
    expectTypeOf((controller: Controller, post: Post) => {
      const body = jsonOf(controller, { json: post, status: 200 });
      expectTypeOf(body).toEqualTypeOf<{ id: number; title: string }>();
      expectTypeOf(jsonOf(controller, { json: { ok: true } })).toEqualTypeOf<{ ok: boolean }>();
    }).toBeFunction();
  });

  it("types a relation as an array of serialized records", () => {
    expectTypeOf((controller: Controller) => {
      const body = jsonOf(controller, { json: Post.all(), status: ":ok" });
      expectTypeOf(body).toEqualTypeOf<{ id: number; title: string }[]>();
    }).toBeFunction();
  });
});

class Override extends Base {
  declare id: number;
  override asJson() {
    return { id: this.id };
  }
}

describe("typed asJson", () => {
  it("types only: and a root: literal", () => {
    expectTypeOf((post: Post) => {
      expectTypeOf(post.asJson({ only: ["id"] })).toExtend<{ id: number }>();
      expectTypeOf(post.asJson({ only: ["id"], root: "post" })).toExtend<{
        post: { id: number };
      }>();
      expectTypeOf(post.asJson({ only: ["id"], root: false })).toExtend<{ id: number }>();
      expectTypeOf(post.asJson({ only: ["id"], root: true })).toExtend<
        Record<string, { id: number }>
      >();
    }).toBeFunction();
  });

  it("types an absent root: by the class's includeRootInJson", () => {
    expectTypeOf((post: Post, rooted: RootedPost, named: NamedRootPost) => {
      expectTypeOf(post.asJson({ only: ["id"] })).toExtend<{ id: number }>();
      expectTypeOf(rooted.asJson({ only: ["id"] })).toExtend<Record<string, { id: number }>>();
      expectTypeOf(rooted.asJson({ only: ["id"] })).not.toExtend<{ id: number }>();
      expectTypeOf(rooted.asJson()).toExtend<Record<string, { title: string }>>();
      expectTypeOf(named.asJson({ only: ["id"] })).toExtend<{ entry: { id: number } }>();
      expectTypeOf(rooted.asJson({ only: ["id"], root: false })).toExtend<{ id: number }>();
      expectTypeOf(rooted.asJson({ only: ["id"], root: "post" })).toExtend<{
        post: { id: number };
      }>();
    }).toBeFunction();
  });

  it("types a class flag declared string or boolean as an explicit root: of that type", () => {
    expectTypeOf((wide: WideRootPost, maybe: MaybeRootPost) => {
      expectTypeOf(wide.asJson({ only: ["id"] })).toExtend<Record<string, { id: number }>>();
      expectTypeOf(wide.asJson({ only: ["id"] })).not.toExtend<{ id: number }>();
      expectTypeOf(maybe.asJson({ only: ["id"] })).toExtend<
        { id: number } | Record<string, { id: number }>
      >();
      expectTypeOf(maybe.asJson({ only: ["id"] })).not.toExtend<{ id: number }>();
    }).toBeFunction();
  });

  it("types a boolean root: as either arm", () => {
    expectTypeOf((post: Post, root: boolean) => {
      expectTypeOf(post.asJson({ only: ["id"], root })).toExtend<
        { id: number } | Record<string, { id: number }>
      >();
    }).toBeFunction();
  });

  it("rejects a misspelled only: key", () => {
    expectTypeOf((post: Post) => {
      // @ts-expect-error "idd" is not an attribute of Post
      post.asJson({ only: ["idd"] });
    }).toBeFunction();
  });

  it("lets a subclass override asJson with a concrete return", () => {
    expectTypeOf((record: Override) => {
      expectTypeOf(record.asJson()).toEqualTypeOf<{ id: number }>();
    }).toBeFunction();
  });
});
