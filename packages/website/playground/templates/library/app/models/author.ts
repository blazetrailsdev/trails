import { ApplicationRecord } from "./application-record.ts";

export class Author extends ApplicationRecord {
  static {
    this.hasMany("books", { dependent: "destroy" });
    this.validates("name", { presence: true, uniqueness: true });
    this.validates("born", { numericality: { onlyInteger: true }, allowNil: true });
  }
}
