import { describe, expectTypeOf, it } from "vitest";
import type { Relation } from "@blazetrails/activerecord";
import { Book } from "./book.js";
import { Book as CpkBook } from "./cpk/book.js";
import { Post as CpkPost } from "./cpk/post.js";
import { Post } from "./post.js";

describe("two models of one class name in different modules", () => {
  it("each answer their own class method through a relation, whichever loads first", () => {
    expectTypeOf(CpkBook.all().top(1)).toEqualTypeOf<Relation<CpkBook>>();
    expectTypeOf(Book.all().top(1)).toEqualTypeOf<Relation<Book>>();
    expectTypeOf(CpkPost.all().top(1)).toEqualTypeOf<Relation<CpkPost>>();
    expectTypeOf(Post.all().top(1)).toEqualTypeOf<Relation<Post>>();
  });

  it("resolve an association named after its owner to the top-level model", () => {
    const book = new CpkBook();
    expectTypeOf(book.book).resolves.toEqualTypeOf<Book | null>();
  });

  it("each answer their own scope through a relation", () => {
    expectTypeOf(CpkBook.all().limitBy(1)).toEqualTypeOf<Relation<CpkBook>>();
    expectTypeOf(Book.all().limitBy(1)).toEqualTypeOf<Relation<Book>>();
    expectTypeOf(CpkPost.all().limitBy(1)).toEqualTypeOf<Relation<CpkPost>>();
    expectTypeOf(Post.all().limitBy(1)).toEqualTypeOf<Relation<Post>>();
  });
});
