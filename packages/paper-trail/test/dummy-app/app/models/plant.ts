import { constSet } from "@blazetrails/ruby-compat/include";
import type { Base } from "@blazetrails/activerecord";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { camelize } from "@blazetrails/activesupport";
import { ApplicationRecord } from "./application-record.js";

export class Plant extends ApplicationRecord {
  declare species: string | null;

  static {
    constSet(TopLevel, "Plant", this);
    this.hasPaperTrail();
    this.inheritanceColumn = "species";
  }

  static override stiClassFor(typeName: string): typeof Base {
    return super.stiClassFor(camelize(typeName));
  }
}
