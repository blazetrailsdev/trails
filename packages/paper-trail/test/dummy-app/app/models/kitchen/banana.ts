import { constSet } from "@blazetrails/ruby-compat/include";
import type { Time } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { ApplicationRecord } from "../application-record.js";
import { Kitchen } from "../kitchen.js";
import "../../versions/kitchen/banana-version.js";

export class Banana extends ApplicationRecord {
  declare created_at: Time | TimeWithZone | null;
  declare updated_at: Time | TimeWithZone | null;

  static {
    constSet(Kitchen, "Banana", this);
    this.hasPaperTrail({ versions: { className: "Kitchen::BananaVersion" } });
  }
}
