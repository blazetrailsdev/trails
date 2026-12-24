import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Boolit extends ApplicationRecord {
  declare name: string | null;
  declare scoped: boolean | null;

  static {
    constSet(TopLevel, "Boolit", this);
    this.defaultScope(function () {
      return this.where({ scoped: true });
    });
    this.hasPaperTrail();
  }
}
