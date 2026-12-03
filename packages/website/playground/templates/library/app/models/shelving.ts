import { ApplicationRecord } from "./application-record.ts";

export class Shelving extends ApplicationRecord {
  static SHELVES = { want_to_read: "Want to read", reading: "Currently reading", read: "Read" };

  static {
    this.belongsTo("reader");
    this.belongsTo("book");
    this.validates("shelf", { inclusion: { in: Object.keys(Shelving.SHELVES) } });
    this.validates("book_id", { uniqueness: { scope: "reader_id" } });
  }

  shelfName(): string {
    return Shelving.SHELVES[this.shelf as keyof typeof Shelving.SHELVES];
  }
}
