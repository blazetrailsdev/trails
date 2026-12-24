import { constSet } from "@blazetrails/ruby-compat/include";
import type { Base, Relation } from "@blazetrails/activerecord";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { PrefixVersionsInspectWithCount } from "./concerns/prefix-versions-inspect-with-count.js";
import { ApplicationRecord } from "./application-record.js";

export class Thing extends ApplicationRecord {
  declare name: string | null;
  declare person_id: number | null;

  static {
    constSet(TopLevel, "Thing", this);
    this.hasPaperTrail({
      versions: {
        scope(this: Relation<Base>) {
          return this.order("id desc");
        },
        extend: PrefixVersionsInspectWithCount,
      },
    });
    this.belongsTo("person", null, { optional: true });
  }
}
