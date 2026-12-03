import { ApplicationRecord } from "./application-record.ts";

export class Shelving extends ApplicationRecord {
  static SHELF_NAMES = { want_to_read: "Want to read", reading: "Currently reading", read: "Read" };

  static {
    this.belongsTo("reader");
    this.belongsTo("book");
    this.enum(
      "shelf",
      { want_to_read: "want_to_read", reading: "reading", read: "read" },
      { validate: true },
    );
    this.validates("book_id", { uniqueness: { scope: "reader_id" } });
  }

  shelfName(): string {
    return Shelving.SHELF_NAMES[this.shelf];
  }
}
