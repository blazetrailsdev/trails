import type { Post } from "../models/post.js";

declare const posts: Post[];
declare const params: { title: string };

export class PostsController {
  declare render: <J>(options: { json?: J; status?: string | number }) => void;

  index(): void {
    this.render({ json: posts });
  }

  show(): void {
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
    this.render({ json: JSON.parse("{}") as Record<string, unknown> });
  }
}
