import { constSet } from "@blazetrails/ruby-compat/include";
import { ApplicationRecord } from "../application-record.js";
import { On } from "../on.js";

export class EmptyArray extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(On, "EmptyArray", this);
    this.tableName = "on_empty_array";
    this.hasPaperTrail({ on: [] });
  }
}
