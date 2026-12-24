import { Base } from "@blazetrails/activerecord";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "../../../../namespaces.js";
import {
  VersionConcern,
  type VersionClass,
  type VersionRecord,
} from "../../../../version-concern.js";

class VersionModel extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Version" });
    include(this, VersionConcern);
  }
}

export type Version = VersionRecord;
export const Version = VersionModel as unknown as VersionClass;

PaperTrail.Version = constSet(PaperTrail, "Version", Version);
