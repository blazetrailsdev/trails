import { Concern, extend, weeks } from "@blazetrails/activesupport";

interface Host {
  devise(...modules: (string | Record<string, unknown>)[]): void;
  validatesLengthOf(attribute: string, options: Record<string, unknown>): void;
  validatesUniquenessOf(attribute: string, options: Record<string, unknown>): void;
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
