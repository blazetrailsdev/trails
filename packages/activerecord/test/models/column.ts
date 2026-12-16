import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Record } from "./record.js";
import { Base } from "../../lib/base.js";

export class Column extends Base {
  declare record_id: number;

  static {
    this.belongsTo("record");
  }
}
constSet(TopLevel, "Column", Column);
DescendantsTracker.registerSubclass(Base, Column);
export interface Column {
  get record(): Record | null | Promise<Record | null>;
  set record(value: Record | null);
}
