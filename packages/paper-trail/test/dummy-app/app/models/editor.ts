import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Editor extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(TopLevel, "Editor", this);
    this.hasMany("editorships", { dependent: "destroy" });
  }
}
