import { ApplicationRecord } from "./application-record.ts";

export class Genre extends ApplicationRecord {
  static {
    this.hasMany("books");
    this.validates("name", { presence: true, uniqueness: true });
  }
}
