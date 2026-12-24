import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Whatchamajigger extends ApplicationRecord {
  declare name: string | null;
  declare owner_type: string | null;
  declare owner_id: number | null;

  static {
    constSet(TopLevel, "Whatchamajigger", this);
    this.hasPaperTrail();
    this.belongsTo("owner", null, { polymorphic: true, optional: true });
  }
}
