import { squish } from "@blazetrails/activesupport";
import { ApplicationRecord } from "./application-record.ts";

export class Post extends ApplicationRecord {
  static {
    this.hasMany("comments", { dependent: "destroy" });
    this.scope("published", function () {
      return this.where({ published: true }).order({ created_at: "desc" });
    });
    this.scope("recent", function () {
      return this.order({ created_at: "desc" });
    });
    this.validates("title", { presence: true, length: { maximum: 80 } });
    this.validates("body", { length: { maximum: 2000 } });
    this.beforeValidation((post: Post) => {
      post.title = post.title == null ? post.title : squish(post.title);
    });
  }
}
