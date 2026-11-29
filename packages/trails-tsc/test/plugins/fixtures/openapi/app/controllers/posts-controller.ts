import type { Post } from "../models/post.js";

declare const posts: Post[];
declare const params: { title: string; summary: string };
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
    if (params.summary === "1") {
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
    if (params.title === "") {
      this.render({ json: { errors: ["title can't be blank"] }, status: ":unprocessable_entity" });
      return;
    }
    this.render({ json: posts[0], status: ":created" });
  }

  destroy(): void {
    if (params.title === "") this.render({ json: null, status: ":bogus" });
    this.render({ json: JSON.parse("{}") as Record<string, unknown> });
  }

  feed(): void {
    const feed: Feed = { titles: posts.map((post) => post.title) };
    this.render({ json: feed });
  }
}
