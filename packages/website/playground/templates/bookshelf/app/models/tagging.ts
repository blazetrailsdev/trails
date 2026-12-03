import { ApplicationRecord } from "./application-record.ts";

export class Tagging extends ApplicationRecord {
  static {
    this.belongsTo("book");
    this.belongsTo("tag");
    this.validates("tag_id", { uniqueness: { scope: "book_id" } });
  }
}
