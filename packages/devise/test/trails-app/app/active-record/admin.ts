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
  declare static reconfirmable: boolean;
  declare static toAdapter: () => { findFirst(options?: object): Promise<Admin | null> };
  declare static confirmByToken: (confirmationToken: string | null) => Promise<Admin>;
  declare static sendConfirmationInstructions: (attributes?: object) => Promise<Admin>;
  declare static findByUnconfirmedEmailWithErrors: (attributes?: object) => Promise<Admin>;
  declare static unlockAccessByToken: (unlockToken: string) => Promise<Admin>;
  declare static sendUnlockInstructions: (attributes?: object) => Promise<Admin>;
  declare static sendResetPasswordInstructions: (attributes?: object) => Promise<Admin>;
  declare static resetPasswordByToken: (attributes?: object) => Promise<Admin>;
  declare static withResetPasswordToken: (token: string) => Promise<Admin | null>;
  declare static serializeIntoCookie: (record: Admin) => unknown[];
  declare static serializeFromCookie: (...args: unknown[]) => Promise<Admin | null>;
  static {
    include(this, Shim);
    include(this, SharedAdmin);
  }
}
constSet(TopLevel, "Admin", Admin);
