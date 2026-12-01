import { ApplicationRecord } from "./application-record.ts";

export class Book extends ApplicationRecord {
  static {
    this.belongsTo("author", { counterCache: true });
    this.validates("title", { presence: true });
    this.validates("isbn", { uniqueness: true, format: { with: /^\d{13}$/ } });
    this.validates("published_year", { numericality: { greaterThan: 1400 } });
  }
}
