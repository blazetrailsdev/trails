import type { SerializedJson } from "../../../../../../../activemodel/lib/serialization.js";
import type { ApplicationRecord } from "../models/application-record.js";
import type { Post } from "../../lib/models/post.js";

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

  show(): void {
    this.render({ json: shown });
  }
}
