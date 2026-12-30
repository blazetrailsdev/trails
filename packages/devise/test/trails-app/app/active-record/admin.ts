import { Base } from "@blazetrails/activerecord";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Devise } from "../../../../lib/index.js";
import type { AdminColumns } from "../../../orm/active-record.js";
import { SharedAdmin } from "../../lib/shared-admin.js";
import { Shim } from "./shim.js";

export interface Admin extends SharedAdmin, AdminColumns {}

export class Admin extends Base {
  declare static reconfirmable: Devise.Models.Confirmable.ClassMethods["reconfirmable"];
  declare static toAdapter: () => { findFirst(options?: object): Promise<Admin | null> };
  declare static confirmByToken: Devise.Models.Confirmable.ClassMethods["confirmByToken"];
  declare static sendConfirmationInstructions: Devise.Models.Confirmable.ClassMethods["sendConfirmationInstructions"];
  declare static findByUnconfirmedEmailWithErrors: Devise.Models.Confirmable.ClassMethods["findByUnconfirmedEmailWithErrors"];
  declare static unlockAccessByToken: Devise.Models.Lockable.ClassMethods["unlockAccessByToken"];
  declare static sendUnlockInstructions: Devise.Models.Lockable.ClassMethods["sendUnlockInstructions"];
  declare static sendResetPasswordInstructions: Devise.Models.Recoverable.ClassMethods["sendResetPasswordInstructions"];
  declare static resetPasswordByToken: Devise.Models.Recoverable.ClassMethods["resetPasswordByToken"];
  declare static withResetPasswordToken: Devise.Models.Recoverable.ClassMethods["withResetPasswordToken"];
  declare static serializeIntoCookie: Devise.Models.Rememberable.ClassMethods["serializeIntoCookie"];
  declare static serializeFromCookie: Devise.Models.Rememberable.ClassMethods["serializeFromCookie"];
  static {
    include(this, Shim);
    include(this, SharedAdmin);
  }
}
constSet(TopLevel, "Admin", Admin);
