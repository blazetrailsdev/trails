import { constSet } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Kitchen } from "../../models/kitchen.js";

export class BananaVersion extends PaperTrail.Version {
  static {
    constSet(Kitchen, "BananaVersion", this);
    this.tableName = "banana_versions";
  }
}
