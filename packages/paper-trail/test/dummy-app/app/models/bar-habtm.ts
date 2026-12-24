import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class BarHabtm extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(TopLevel, "BarHabtm", this);
    this.hasAndBelongsToMany("fooHabtms");
    this.hasPaperTrail();
  }
}
