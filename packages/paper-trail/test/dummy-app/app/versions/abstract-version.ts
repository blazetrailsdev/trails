import { constSet } from "@blazetrails/ruby-compat/include";
import { include } from "@blazetrails/activesupport";
import { VersionConcern } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "../models/application-record.js";

export class AbstractVersion extends ApplicationRecord {
  static {
    constSet(TopLevel, "AbstractVersion", this);
    include(this, VersionConcern);
    this.abstractClass = true;
  }
}
