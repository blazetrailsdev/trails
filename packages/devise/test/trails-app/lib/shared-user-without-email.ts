import { Concern, extend } from "@blazetrails/activesupport";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";

interface Host {
  devise(...modules: (string | Record<string, unknown>)[]): void;
}

export const SharedUserWithoutEmail = {
  isEmailChanged(): never {
    throw new NoMethodError();
  },

  isRespondTo(methodName: string, includeAll = false): unknown {
    if (methodName === "isEmailChanged") return false;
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
