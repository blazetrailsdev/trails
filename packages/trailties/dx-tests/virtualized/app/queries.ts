import type { Base, Range, Relation } from "@blazetrails/activerecord";
import type { Float } from "@blazetrails/ruby-compat/numeric";
import { Author } from "./models/author.js";
import { Post } from "./models/post.js";

interface OptionalFilter {
  name?: string;
}

interface AuthorFilter {
  name: string;
  created_at?: string;
}

export function accepted(
  author: Author,
  params: Record<string, unknown>,
  filter: AuthorFilter,
  optional: { name: string } | undefined,
  partial: OptionalFilter,
  either: { name: string } | { id: number },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- an app may type its filter this way
  loose: Record<string, any>,
): Relation<Post>[] {
  return [
    Post.order({ created_at: "desc", id: "asc" }),
    Post.order("title", { created_at: ":desc" }, null),
    Post.all().order({ "posts.created_at": "desc" }).order(["title"]),
    Post.joins("author").order({ authors: { name: "asc" } }),
    Post.where({ status: "draft", author }),
    Post.where({ author_id: [1, 2], id: null }),
    Post.joins("author").where({ authors: { name: "dean" }, "posts.title": "x" }),
    Post.joins("author").where({ authors: filter }),
    Post.joins("author").where({ authors: optional }),
    Post.joins("author").where({ authors: partial }),
    Post.joins("author").where({ authors: either }),
    Post.joins("author").where({ authors: loose }),
    Post.joins("author").where({ authors: params }),
    Post.where(params).where("title = ?", "x").where(["title = ?", "x"]),
    Post.where(new Map([[["id", "title"], [[1, "x"]]]])),
    Post.published().where({ title: "x" }).order({ title: "asc" }),
  ];
}

export function rejected(
  author: Author,
  at: Temporal.Instant,
  range: Range<number>,
  float: Float,
  params: { get(key: string): unknown },
  value: object,
  mixed: Temporal.Instant | { name: string },
): unknown[] {
  return [
    Post.where({ author_id: params.get("author_id") }),
    // @ts-expect-error the column is author_id
    Post.where({ authorId: params.get("author_id") }),
    // @ts-expect-error the column is created_at
    Post.all().where({ createdAt: params.get("d") }),
    // @ts-expect-error the column is created_at
    Post.all().where({ createdAt: params.get("d")! }),
    // @ts-expect-error the column is created_at
    Post.where({ createdAt: value }),
    // @ts-expect-error the column is created_at
    Post.where({ createdAt: mixed }),
    // @ts-expect-error the column is created_at
    Post.order({ createdAt: "desc" }),
    // @ts-expect-error the column is created_at
    Post.all().order({ title: "asc", createdAt: "desc" }),
    // @ts-expect-error the column is created_at
    author.posts.order({ createdAt: "desc" }),
    // @ts-expect-error the column is author_id
    Post.where({ authorId: 1 }),
    // @ts-expect-error the column is author_id
    Post.all().where({ title: "x", authorId: [1] }),
    // @ts-expect-error the column is author_id
    author.posts.where({ authorId: 1 }),
    // @ts-expect-error the column is created_at
    Post.where({ createdAt: at }),
    // @ts-expect-error the column is created_at
    Post.all().where({ createdAt: at }),
    // @ts-expect-error the column is created_at
    Post.where({ createdAt: range }),
    // @ts-expect-error the column is author_id
    Post.where({ authorId: author }),
    // @ts-expect-error the column is author_id
    Post.where({ authorId: Author.all() }),
    // @ts-expect-error the column is author_id
    Post.where({ authorId: float }),
    // @ts-expect-error a method is not a column
    Post.where({ save: true }),
    // @ts-expect-error a direction is one of asc and desc
    Post.order({ title: "up" }),
  ];
}

export function newest<T extends Base>(relation: Relation<T>): Relation<T> {
  return relation.where({ archived: false }).order({ anything: "desc" });
}
