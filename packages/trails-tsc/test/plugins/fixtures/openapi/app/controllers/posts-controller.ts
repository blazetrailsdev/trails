import type { Parameters } from "../../../../../../../actionpack/lib/action-controller/metal/strong-parameters.js";
import type { Post } from "../models/post.js";
import type { Only } from "../models/only.js";
import type { Comment } from "../models/comment.js";

declare const posts: Post[];
declare const query: { title: string; summary: string };
declare const params: Parameters<{ post: { title: string; body: string; tags: string[] } }>;
declare const titles: Only<Post, "id" | "title">[];
declare const ids: Only<Post, "id">[];
declare const comments: Comment[];
declare const view: { render(options: { json: number }): void };

interface Feed {
  titles: string[];
}

export class PostsController {
  declare render: <J>(options: { json?: J; status?: string | number }) => void;

  index(): void {
    this.render({ json: posts });
  }

  show(): void {
    if (query.summary === "1") {
      this.render({ json: { title: posts[0].title } });
      return;
    }
    view.render({ json: 1 });
    [0].forEach(function (this: PostsController) {
      this.render({ json: "ignored", status: 500 });
    });
    this.render({ json: posts[0] });
  }

  create(): void {
    this.postParams();
    if (query.title === "") {
      this.render({ json: { errors: ["title can't be blank"] }, status: ":unprocessable_entity" });
      return;
    }
    this.render({ json: posts[0], status: ":created" });
  }

  update(): void {
    this.audit();
    this.postParams();
    if (query.title === "gone") {
      this.render({ json: null, status: query.summary === "" ? 404 : ":gone" });
      return;
    }
    const conflict: { status: 409 | 423 } = { status: 409 };
    if (query.title === "locked") this.render({ json: null, status: conflict.status });
    this.render({ json: titles[0] });
  }

  destroy(): void {
    if (query.title === "") this.render({ json: null, status: ":bogus" });
    this.render({ json: JSON.parse("{}") as Record<string, unknown> });
  }

  feed(): void {
    const feed: Feed = { titles: posts.map((post) => post.title) };
    this.render({ json: feed });
  }

  titles(): void {
    this.render({ json: titles });
  }

  ids(): void {
    this.render({ json: ids });
  }

  envelope(): void {
    this.render({ json: { posts } });
  }

  comments(): void {
    this.render({ json: comments });
  }

  dated(): void {
    this.render({ json: new Date() });
  }

  private audit() {
    return params.require("post").permit("title");
  }

  private postParams() {
    return params.require("post").permit("title", "body", { tags: [] });
  }
}
