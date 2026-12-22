import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { DeviseSecurityModel } from "../../../orm/active-record.js";
import { ApplicationRecord } from "./application-record.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ApplicationUserRecord extends DeviseSecurityModel {}

export class ApplicationUserRecord extends ApplicationRecord {
  static {
    this.tableName = "users";
  }
}
constSet(TopLevel, "ApplicationUserRecord", ApplicationUserRecord);
