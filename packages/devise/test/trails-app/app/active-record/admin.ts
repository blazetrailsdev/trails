import { Base } from "@blazetrails/activerecord";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { DeviseModel } from "../../../orm/active-record.js";
import { SharedAdmin } from "../../lib/shared-admin.js";
import { Shim } from "./shim.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Admin extends DeviseModel {
  active: boolean | null;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Admin extends Base {
  static {
    include(this, Shim);
    include(this, SharedAdmin);
  }
}
constSet(TopLevel, "Admin", Admin);
