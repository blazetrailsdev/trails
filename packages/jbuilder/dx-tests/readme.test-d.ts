import { Jbuilder } from "@blazetrails/jbuilder";
import { describe, expectTypeOf, it } from "vitest";

describe("Jbuilder", () => {
  it("encodes to a string", () => {
    const json = Jbuilder.encode(async (json) => {
      await json.name("Rails");
      await json.setBang("version", 8);
      json.extractBang({ a: 1 }, "a");
    });
    expectTypeOf(json).toEqualTypeOf<Promise<string>>();
    expectTypeOf(Jbuilder.new()).toEqualTypeOf<Promise<Jbuilder>>();
  });

  it("rejects an option it does not take", () => {
    // @ts-expect-error Ruby raises ArgumentError: unknown keyword: :indent
    Jbuilder.encode({ indent: 2 }, () => {});
  });
});

describe("a block", () => {
  const posts = [{ title: "a" }];

  it("types the element it is given", () => {
    Jbuilder.encode(async (json) => {
      await json.arrayBang(posts, (post) => json.title(post.title));
      await json.setBang("posts", posts, (post) => json.title(post.title));
      await json.call(posts, (post: { title: string }) => json.title(post.title));
      // @ts-expect-error Ruby raises NoMethodError: undefined method 'name' for the post
      await json.arrayBang(posts, (post) => post.name);
    });
  });

  it("types the element of a collection that may be nil, which yields nothing", () => {
    const nullable = posts as typeof posts | null;
    const optional = posts as typeof posts | undefined;
    Jbuilder.encode(async (json) => {
      await json.arrayBang(nullable, (post) => json.title(post.title));
      await json.setBang("posts", optional, (post) => json.title(post.title));
      await json.call(nullable, (post) => json.title(post.title));
      // @ts-expect-error Ruby raises NoMethodError: undefined method 'name' for the post
      await json.arrayBang(nullable, (post) => post.name);
    });
  });

  it("types the builder it is given", () => {
    Jbuilder.encode(async (json) => {
      await json.setBang("author", (author) => {
        expectTypeOf(author).toEqualTypeOf<Jbuilder>();
      });
    });
  });
});
