import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Fluxor extends ApplicationRecord {
  declare name: string | null;
  declare widget_id: number | null;

  static {
    constSet(TopLevel, "Fluxor", this);
    this.belongsTo("widget", null, { optional: true });
  }
}
