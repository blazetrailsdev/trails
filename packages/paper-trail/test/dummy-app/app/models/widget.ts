import { constSet } from "@blazetrails/ruby-compat/include";
import type { CollectionProxy } from "@blazetrails/activerecord";
import type { Date as RubyDate, Time } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Fluxor } from "./fluxor.js";
import type { Whatchamajigger } from "./whatchamajigger.js";
import { ApplicationRecord } from "./application-record.js";
import type { Wotsit } from "./wotsit.js";

export class Widget extends ApplicationRecord {
  static readonly EXCLUDED_NAME = "Biglet";

  declare name: string | null;
  declare a_text: string | null;
  declare an_integer: number | null;
  declare a_float: number | null;
  declare a_decimal: unknown;
  declare a_datetime: Time | TimeWithZone | null;
  declare a_time: Time | TimeWithZone | null;
  declare a_date: RubyDate | null;
  declare a_boolean: boolean | null;
  declare "type": string | null;
  declare created_at: Time | TimeWithZone | null;
  declare updated_at: Time | TimeWithZone | null;
  declare wotsit: Promise<Wotsit | null> | Wotsit | null;
  declare fluxors: CollectionProxy<Fluxor>;
  declare whatchamajiggers: CollectionProxy<Whatchamajigger>;
  declare createWotsit: (attributes: Record<string, unknown>) => Promise<Wotsit>;

  static {
    constSet(TopLevel, "Widget", this);
    this.hasPaperTrail();
    this.hasOne("wotsit");
    this.hasMany("fluxors", function () {
      return this.order("name");
    });
    this.hasMany("whatchamajiggers", { as: "owner" });
    this.validates("name", { exclusion: { in: [Widget.EXCLUDED_NAME] } });
  }
}
