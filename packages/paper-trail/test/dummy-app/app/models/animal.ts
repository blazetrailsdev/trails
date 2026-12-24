import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Animal extends ApplicationRecord {
  declare name: string | null;
  declare species: string | null;

  static {
    constSet(TopLevel, "Animal", this);
    this.hasPaperTrail();
    this.inheritanceColumn = "species";
  }
}
