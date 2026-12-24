import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Section extends ApplicationRecord {
  declare chapter_id: number | null;
  declare name: string | null;

  static {
    constSet(TopLevel, "Section", this);
    this.belongsTo("chapter");
    this.hasMany("paragraphs", { dependent: "destroy" });
    this.hasPaperTrail();
  }
}
