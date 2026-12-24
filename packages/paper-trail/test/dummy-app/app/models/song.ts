import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Song extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(TopLevel, "Song", this);
    this.hasPaperTrail();
    this.attribute("name", "string");
  }

  get length(): number {
    return Math.floor((this.readAttribute("length") as number) / 60);
  }

  set length(minutes: number) {
    this.writeAttribute("length", Math.trunc(minutes) * 60);
  }
}
