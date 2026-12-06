import { include, type Included } from "@blazetrails/activesupport";
import { constSet, TopLevel } from "@blazetrails/ruby-compat";
import { Attachable } from "@blazetrails/actiontext/attachable.js";
import { ApplicationRecord } from "./application-record.js";

export class Person extends ApplicationRecord {
  static {
    include(this, Attachable);
  }

  declare attachableSgid: Included<typeof Attachable>["attachableSgid"];

  declare name: string | null;

  initials(): string {
    return this.name!.split(/\s+/)
      .map((word) => word[0])
      .join("")
      .toUpperCase();
  }

  get contentType(): string {
    return "application/vnd.actiontext.mention";
  }
}
constSet(TopLevel, "Person", Person);
