import { constSet } from "@blazetrails/ruby-compat/include";
import { ApplicationRecord } from "../application-record.js";
import { On } from "../on.js";

export class Touch extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(On, "Touch", this);
    this.tableName = "on_touch";
    this.hasPaperTrail({ on: ["touch"] });
  }
}
