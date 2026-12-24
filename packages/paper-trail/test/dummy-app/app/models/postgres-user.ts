import { constSet } from "@blazetrails/ruby-compat/include";
import type { Time } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class PostgresUser extends ApplicationRecord {
  declare name: string | null;
  declare post_ids: number[] | null;
  declare login_times: (Time | TimeWithZone)[] | null;
  declare created_at: Time | TimeWithZone | null;
  declare updated_at: Time | TimeWithZone | null;

  static {
    constSet(TopLevel, "PostgresUser", this);
    this.hasPaperTrail();
  }
}
