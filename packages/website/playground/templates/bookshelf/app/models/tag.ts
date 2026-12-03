import { ApplicationRecord } from "./application-record.ts";

export class Tag extends ApplicationRecord {
  static {
    this.hasMany("taggings", { dependent: "destroy" });
    this.hasMany("books", { through: "taggings" });
    this.validates("name", { presence: true, uniqueness: true });
  }
}
