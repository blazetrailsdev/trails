import { Base } from "@blazetrails/activerecord";
import { mattrAccessor } from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { DeviseModel } from "../../../orm/active-record.js";
import { SharedUser } from "../../lib/shared-user.js";
import { Shim } from "./shim.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface User extends DeviseModel {
  username: string | null;
  facebook_token: string | null;
  otherKey: unknown;
  created_at: Time | null;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class User extends Base {
  declare static authenticationKeys: string[];
  declare static reconfirmable: boolean;
  declare static maximumAttempts: number;
  declare static toAdapter: () => {
    findFirst(options?: object): Promise<User | null>;
    findAll(options?: object): ReturnType<typeof Base.where>;
  };
  declare static confirmByToken: (confirmationToken: string | null) => Promise<User>;
  declare static sendConfirmationInstructions: (attributes?: object) => Promise<User>;
  declare static findByUnconfirmedEmailWithErrors: (attributes?: object) => Promise<User>;
  declare static unlockAccessByToken: (unlockToken: string) => Promise<User>;
  declare static sendUnlockInstructions: (attributes?: object) => Promise<User>;
  declare static sendResetPasswordInstructions: (attributes?: object) => Promise<User>;
  declare static resetPasswordByToken: (attributes?: object) => Promise<User>;
  declare static withResetPasswordToken: (token: string) => Promise<User | null>;
  declare static serializeIntoCookie: (record: User) => unknown[];
  declare static serializeFromCookie: (...args: unknown[]) => Promise<User | null>;
  declare static validationsPerformed: boolean | null;
  declare static findForDatabaseAuthentication: (conditions: object) => Promise<User | null>;
  declare static findForAuthentication: (taintedConditions: object) => Promise<User | null>;
  declare static findFirstByAuthConditions: (
    taintedConditions: object,
    opts?: object,
  ) => Promise<User | null>;
  declare static findOrInitializeWithErrors: (
    requiredAttributes: string[],
    attributes: unknown,
    error?: string,
  ) => Promise<User>;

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
