import type { Base } from "@blazetrails/activerecord";
import { Concern, extend } from "@blazetrails/activesupport";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import type { Devise } from "../../../lib/index.js";

type Host = Pick<typeof Base, "devise">;

export interface SharedUserWithoutEmail
  extends
    Devise.Models.Authenticatable,
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Lockable,
    Devise.Models.Recoverable,
    Devise.Models.Registerable,
    Devise.Models.Rememberable,
    Devise.Models.Timeoutable,
    Devise.Models.Trackable {}

export const SharedUserWithoutEmail = {
  emailChanged(): never {
    throw new NoMethodError();
  },

  isRespondTo(methodName: string, includeAll = false): unknown {
    if (methodName === "emailChanged") return false;
    return rbCallSuper(this, SharedUserWithoutEmail.isRespondTo, methodName, includeAll);
  },
};
extend(SharedUserWithoutEmail, Concern);
Concern.included.call(SharedUserWithoutEmail, null, function (this: Host) {
  this.devise(
    "databaseAuthenticatable",
    "lockable",
    "recoverable",
    "registerable",
    "rememberable",
    "timeoutable",
    "trackable",
  );
});
