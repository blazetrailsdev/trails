import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Widget extends ApplicationRecord {
  static {
    this.belongsTo("user");
    this.validatesAssociated("user");
  }
}
constSet(TopLevel, "Widget", Widget);
