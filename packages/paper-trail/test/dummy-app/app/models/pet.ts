import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Pet extends ApplicationRecord {
  declare owner_id: number | null;
  declare animal_id: number | null;

  static {
    constSet(TopLevel, "Pet", this);
    this.belongsTo("owner", null, { className: "Person", optional: true });
    this.belongsTo("animal", null, { optional: true });
    this.hasPaperTrail();
  }
}
