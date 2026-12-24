import { Base } from "@blazetrails/activerecord";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "../../../../namespaces.js";
import { VersionConcern, type VersionClass } from "../../../../version-concern.js";

export class Version extends (Base as unknown as VersionClass) {
  static {
    include(this, VersionConcern);
  }
}

PaperTrail.Version = constSet(PaperTrail, "Version", Version);
