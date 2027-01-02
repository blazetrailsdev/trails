import { ApplicationRecord } from "./application-record.js";
import type { User } from "./user.js";

export class Post extends ApplicationRecord {
  declare title: string;
  declare body: string | null;
  declare publishedAt: Temporal.Instant | null;
  declare author: Promise<User>;
  declare parent: Promise<Post | null>;

  static {
    this.belongsTo("author", { className: "User" });
    this.belongsTo("parent", { className: "Post", optional: true });
  }
}
