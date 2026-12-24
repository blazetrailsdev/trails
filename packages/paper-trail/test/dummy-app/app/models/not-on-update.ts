import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class NotOnUpdate extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(TopLevel, "NotOnUpdate", this);
    this.hasPaperTrail({ on: ["create", "destroy"] });
  }
}
