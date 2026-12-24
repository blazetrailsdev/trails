import { constSet } from "@blazetrails/ruby-compat/include";
import { Family } from "./family.js";
import { Family as FamilyModule } from "../family.js";

export class CelebrityFamily extends Family {
  static {
    constSet(FamilyModule, "CelebrityFamily", this);
  }
}
