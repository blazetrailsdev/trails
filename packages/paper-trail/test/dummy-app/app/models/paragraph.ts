import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Paragraph extends ApplicationRecord {
  declare section_id: number | null;
  declare name: string | null;

  static {
    constSet(TopLevel, "Paragraph", this);
    this.belongsTo("section");
    this.hasPaperTrail();
  }
}
