import { Concern, extend } from "@blazetrails/activesupport";

interface Host {
  devise(...modules: (string | Record<string, unknown>)[]): void;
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
