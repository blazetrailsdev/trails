import { ApplicationRecord } from "./application-record.ts";

export class Reader extends ApplicationRecord {
  static {
    this.hasMany("reviews", { dependent: "destroy" });
    this.hasMany("shelvings", { dependent: "destroy" });
    this.hasMany("books", { through: "shelvings" });
    this.validates("name", { presence: true, uniqueness: true, length: { maximum: 40 } });
  }
}
