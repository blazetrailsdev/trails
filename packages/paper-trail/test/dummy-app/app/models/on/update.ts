import { constSet } from "@blazetrails/ruby-compat/include";
import { ApplicationRecord } from "../application-record.js";
import { On } from "../on.js";

export class Update extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(On, "Update", this);
    this.tableName = "on_update";
    this.hasPaperTrail({ on: ["update"] });
  }
}
