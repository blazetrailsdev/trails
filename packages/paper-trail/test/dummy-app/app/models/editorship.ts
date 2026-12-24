import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Editorship extends ApplicationRecord {
  declare book_id: number | null;
  declare editor_id: number | null;

  static {
    constSet(TopLevel, "Editorship", this);
    this.belongsTo("book");
    this.belongsTo("editor");
    this.hasPaperTrail();
  }
}
