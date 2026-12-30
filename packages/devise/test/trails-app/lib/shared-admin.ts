import type { Base } from "@blazetrails/activerecord";
import { Concern, extend, weeks } from "@blazetrails/activesupport";
import type { Devise } from "../../../lib/index.js";

interface Host extends Pick<typeof Base, "devise"> {
  validatesLengthOf(attribute: string, options: Record<string, unknown>): void;
  validatesUniquenessOf(attribute: string, options: Record<string, unknown>): void;
}

export interface SharedAdmin
  extends
    Devise.Models.Authenticatable,
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Registerable,
    Devise.Models.Timeoutable,
    Devise.Models.Recoverable,
    Devise.Models.Lockable,
    Devise.Models.Confirmable {
  _bypassConfirmationPostpone?: boolean;
  rawConfirmationToken(): string | null;
}

export const SharedAdmin = {
  rawConfirmationToken(this: { _rawConfirmationToken?: string | null }): string | null {
    return this._rawConfirmationToken ?? null;
  },
};
extend(SharedAdmin, Concern);
Concern.included.call(SharedAdmin, null, function (this: Host) {
  this.devise(
    "databaseAuthenticatable",
    "registerable",
    "timeoutable",
    "recoverable",
    "lockable",
    "confirmable",
    {
      unlockStrategy: "time",
      lockStrategy: "none",
      allowUnconfirmedAccessFor: weeks(2),
      reconfirmable: true,
    },
  );

  this.validatesLengthOf("reset_password_token", { minimum: 3, allowBlank: true });
  this.validatesUniquenessOf("email", { allowBlank: true, if: ":isDeviseWillSaveChangeToEmail" });
});
