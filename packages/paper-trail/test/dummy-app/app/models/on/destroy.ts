import { constSet } from "@blazetrails/ruby-compat/include";
import { ApplicationRecord } from "../application-record.js";
import { On } from "../on.js";

export class Destroy extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(On, "Destroy", this);
    this.tableName = "on_destroy";
    this.hasPaperTrail({ on: ["destroy"] });
  }
}
