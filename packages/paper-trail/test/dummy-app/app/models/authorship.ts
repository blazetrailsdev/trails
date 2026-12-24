import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Book } from "./book.js";
import type { Person } from "./person.js";
import { ApplicationRecord } from "./application-record.js";

export class Authorship extends ApplicationRecord {
  declare book_id: number | null;
  declare author_id: number | null;
  declare book: Promise<Book | null> | Book | null;
  declare author: Promise<Person | null> | Person | null;

  static {
    constSet(TopLevel, "Authorship", this);
    this.belongsTo("book");
    this.belongsTo("author", null, { className: "Person" });
    this.hasPaperTrail();
  }
}
