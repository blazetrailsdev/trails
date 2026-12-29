import { describe, expectTypeOf, it } from "vitest";
import { Base } from "@blazetrails/activerecord";

class Post extends Base {
  declare slug: string;

  override toParam(): string {
    return this.slug;
  }

  override inspect(): string {
    return `#<Post ${this.slug}>`;
  }

  override cacheKey(): string {
    return `posts/${super.cacheKey()}`;
  }

  override isPersisted(): boolean {
    return super.isPersisted();
  }

  override isReadonly(): boolean {
    return true;
  }

  override async touch(...names: Parameters<Base["touch"]>): Promise<boolean> {
    return await super.touch(...names);
  }
}

describe("a model overrides the public instance methods Base declares", () => {
  it("an override keeps the method's type", async () => {
    const post = new Post({});
    expectTypeOf(post.toParam()).toEqualTypeOf<string>();
    expectTypeOf(await post.touch("updated_at")).toEqualTypeOf<boolean>();
    expectTypeOf(post.compare(post)).toEqualTypeOf<number | null>();
    expectTypeOf(post.hash()).toEqualTypeOf<number>();
    expectTypeOf(post.lockBang()).toEqualTypeOf<Promise<Post>>();
    expectTypeOf(post.freeze()).toEqualTypeOf<Post>();
  });
});
