import { constSet } from "@blazetrails/ruby-compat/include";
import type { VersionRecord } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class LegacyWidget extends ApplicationRecord {
  declare name: string | null;
  declare customVersion: VersionRecord | null;

  static {
    constSet(TopLevel, "LegacyWidget", this);
    this.hasPaperTrail({ ignore: "version", version: "customVersion" });
  }
}
