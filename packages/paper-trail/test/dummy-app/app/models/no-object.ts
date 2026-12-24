import { constSet } from "@blazetrails/ruby-compat/include";
import type { Time } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";
import "../versions/no-object-version.js";

export class NoObject extends ApplicationRecord {
  declare letter: string | null;
  declare created_at: Time | TimeWithZone | null;
  declare updated_at: Time | TimeWithZone | null;

  static {
    constSet(TopLevel, "NoObject", this);
    this.hasPaperTrail({
      versions: { className: "NoObjectVersion" },
      meta: { metadatum: 42 },
    });
    this.validates("letter", { length: { is: 1 }, presence: true });
  }
}
