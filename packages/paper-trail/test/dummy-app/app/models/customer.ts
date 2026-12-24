import { constSet } from "@blazetrails/ruby-compat/include";
import type { Time } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Customer extends ApplicationRecord {
  declare name: string | null;
  declare touched_at: Time | TimeWithZone | null;

  static {
    constSet(TopLevel, "Customer", this);
    this.hasMany("orders", { dependent: "destroy" });
    this.hasPaperTrail();
  }
}
