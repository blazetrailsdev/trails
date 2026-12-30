import type { Base } from "@blazetrails/activerecord";
import { Concern, extend } from "@blazetrails/activesupport";
import type { Devise } from "../../../lib/index.js";

type Host = Pick<typeof Base, "devise">;

export interface SharedUserWithoutOmniauth
  extends
    Devise.Models.Authenticatable,
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Confirmable,
    Devise.Models.Lockable,
    Devise.Models.Recoverable,
    Devise.Models.Registerable,
    Devise.Models.Rememberable,
    Devise.Models.Timeoutable,
    Devise.Models.Trackable,
    Devise.Models.Validatable {
  rawConfirmationToken(): string | null;
}

export const SharedUserWithoutOmniauth = {
  rawConfirmationToken(this: { _rawConfirmationToken?: string | null }): string | null {
    return this._rawConfirmationToken ?? null;
  },
};
extend(SharedUserWithoutOmniauth, Concern);
Concern.included.call(SharedUserWithoutOmniauth, null, function (this: Host) {
  this.devise(
    "databaseAuthenticatable",
    "confirmable",
    "lockable",
    "recoverable",
    "registerable",
    "rememberable",
    "timeoutable",
    "trackable",
    "validatable",
    { reconfirmable: false },
  );
});
