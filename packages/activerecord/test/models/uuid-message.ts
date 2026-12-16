import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { UuidEntry } from "./uuid-entry.js";
import { Base } from "../../lib/base.js";

export class UuidMessage extends Base {
  static {
    this.hasOne("uuidEntry", { as: "entryable" });
  }
}
constSet(TopLevel, "UuidMessage", UuidMessage);
DescendantsTracker.registerSubclass(Base, UuidMessage);
export interface UuidMessage {
  get uuidEntry(): UuidEntry | null | Promise<UuidEntry | null>;
  set uuidEntry(value: UuidEntry | null);
}
