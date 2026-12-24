import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Quotation extends ApplicationRecord {
  declare chapter_id: number | null;

  static {
    constSet(TopLevel, "Quotation", this);
    this.belongsTo("chapter");
    this.hasMany("citations", { dependent: "destroy" });
    this.hasPaperTrail();
  }
}
