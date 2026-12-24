import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";
import type { Person } from "./person.js";

export class Vehicle extends ApplicationRecord {
  declare name: string | null;
  declare "type": string | null;
  declare owner_id: number | null;
  declare owner: Promise<Person | null> | Person | null;

  static {
    constSet(TopLevel, "Vehicle", this);
    this.belongsTo("owner", null, { className: "Person", optional: true });
  }
}
