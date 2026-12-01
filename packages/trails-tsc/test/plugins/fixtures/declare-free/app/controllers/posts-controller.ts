import type { SerializedJson } from "../../../../../../../activemodel/lib/serialization.js";
import type { ApplicationRecord } from "../models/application-record.js";
import type { Post } from "../models/post.js";

declare const shown: SerializedJson<
  Post,
  { only: ["id", "title", "viewsCount"] },
  ApplicationRecord
>;

export class PostsController {
  declare render: {
    <J>(options: { json?: J; status?: string | number }): void;
    (template: string, options: { locals: Record<string, unknown> }): void;
  };
  declare post: Post;

  show(): void {
    this.render({ json: shown });
  }

  edit(): void {
    this.render("posts/show", { locals: { title: this.post.title } });
  }
}
