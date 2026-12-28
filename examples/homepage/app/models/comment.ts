import { ApplicationRecord } from "./application-record.ts";
import type { Post } from "./post.ts";
export class Comment extends ApplicationRecord {
  declare post: Promise<Post>;
  static {
    this.belongsTo("post");
  }
}
