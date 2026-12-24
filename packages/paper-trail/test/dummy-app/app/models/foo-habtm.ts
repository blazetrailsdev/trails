import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";
import "./bar-habtm.js";

export class FooHabtm extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(TopLevel, "FooHabtm", this);
    this.hasAndBelongsToMany("barHabtms");
    this.acceptsNestedAttributesFor("barHabtms");
    this.hasPaperTrail();
  }
}
