import { constSet } from "@blazetrails/ruby-compat/include";
import type { Time } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Gadget extends ApplicationRecord {
  declare name: string | null;
  declare brand: string | null;
  declare color: string | null;
  declare created_at: Time | TimeWithZone | null;
  declare updated_at: Time | TimeWithZone | null;

  static {
    constSet(TopLevel, "Gadget", this);
    this.hasPaperTrail({
      ignore: ["brand", { color: (obj: Gadget) => obj.color === "Yellow" }],
    });
  }
}
