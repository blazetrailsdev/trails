import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Citation extends ApplicationRecord {
  declare quotation_id: number | null;

  static {
    constSet(TopLevel, "Citation", this);
    this.belongsTo("quotation");
    this.hasPaperTrail();
  }
}
