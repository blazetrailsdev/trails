import { Base } from "@blazetrails/activerecord";
import { mattrAccessor } from "@blazetrails/activesupport";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Devise } from "../../../../lib/index.js";
import type { UserColumns } from "../../../orm/active-record.js";
import { SharedUser } from "../../lib/shared-user.js";
import { Shim } from "./shim.js";

export interface User extends SharedUser, UserColumns {}

export class User extends Base {
  declare static authenticationKeys: Devise.Models.Authenticatable.ClassMethods["authenticationKeys"];
  declare static reconfirmable: Devise.Models.Confirmable.ClassMethods["reconfirmable"];
  declare static maximumAttempts: Devise.Models.Lockable.ClassMethods["maximumAttempts"];
  declare static toAdapter: () => {
    findFirst(options?: object): Promise<User | null>;
    findAll(options?: object): ReturnType<typeof Base.where>;
  };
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
  declare static validationsPerformed: boolean | null;
  declare static findForDatabaseAuthentication: Devise.Models.DatabaseAuthenticatable.ClassMethods["findForDatabaseAuthentication"];
  declare static findForAuthentication: Devise.Models.Authenticatable.ClassMethods["findForAuthentication"];
  declare static findFirstByAuthConditions: Devise.Models.Authenticatable.ClassMethods["findFirstByAuthConditions"];
  declare static findOrInitializeWithErrors: Devise.Models.Authenticatable.ClassMethods["findOrInitializeWithErrors"];

  static {
    include(this, Shim);
    include(this, SharedUser);

    this.validates("sign_in_count", { presence: true });

    mattrAccessor.call(this, "validationsPerformed");

    this.afterValidation(":afterValidationCallback");
  }

  afterValidationCallback(): void {
    User.validationsPerformed = true;
  }
}
constSet(TopLevel, "User", User);
