import { constSet } from "@blazetrails/ruby-compat/include";
import { ApplicationRecord } from "../application-record.js";
import { On } from "../on.js";

export class Create extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(On, "Create", this);
    this.tableName = "on_create";
    this.hasPaperTrail({ on: ["create"] });
  }
}
