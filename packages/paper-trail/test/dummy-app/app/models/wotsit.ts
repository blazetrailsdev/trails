import { constSet } from "@blazetrails/ruby-compat/include";
import type { Time } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Wotsit extends ApplicationRecord {
  declare name: string | null;
  declare widget_id: number | null;
  declare created_at: Time | TimeWithZone | null;
  declare updated_at: Time | TimeWithZone | null;

  static {
    constSet(TopLevel, "Wotsit", this);
    this.hasPaperTrail();
    this.belongsTo("widget", null, { optional: true });
  }

  createdOn(): unknown {
    return this.created_at!.toDate();
  }
}
