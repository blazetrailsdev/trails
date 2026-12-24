import { constSet } from "@blazetrails/ruby-compat/include";
import type { VersionsProxy } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Document extends ApplicationRecord {
  declare name: string | null;
  declare paperTrailVersions: VersionsProxy;

  static {
    constSet(TopLevel, "Document", this);
    this.hasPaperTrail({
      versions: { name: "paperTrailVersions" },
      on: ["create", "update"],
    });
  }
}
