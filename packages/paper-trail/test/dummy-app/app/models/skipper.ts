import { constSet } from "@blazetrails/ruby-compat/include";
import type { Time } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Skipper extends ApplicationRecord {
  declare name: string | null;
  declare another_timestamp: Time | TimeWithZone | null;
  declare created_at: Time | TimeWithZone | null;
  declare updated_at: Time | TimeWithZone | null;

  static {
    constSet(TopLevel, "Skipper", this);
    this.hasPaperTrail({ ignore: ["created_at"], skip: ["another_timestamp"] });
  }
}
